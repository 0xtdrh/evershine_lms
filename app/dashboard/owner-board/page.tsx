'use client'

/**
 * S143 «Owner board» (owner 2/12): the 10 numbers that matter on one phone screen — each with its target, the change against
 * last month (arrow + colour), and a red one opens its details with one tap. Branch picker: one branch or the whole company
 * (a branch manager sees his branch only). Targets are set on the business-growth page.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ArrowDownRight, ArrowUpRight, ChevronLeft, Minus, RefreshCw, Target } from 'lucide-react'
import type { OwnerBoard } from '@/lib/owner-board/engine'
import { useSession } from 'next-auth/react'
import { OwnerSummaryCard } from '@/components/owner-board/OwnerSummaryCard'
import { LaunchWatchCard } from '@/components/owner-board/LaunchWatchCard'
import type { Tile } from '@/lib/owner-board/calc'
import { FridayBoardView } from '@/components/weekly/FridayBoardView'
import { useUrlTab } from '@/hooks/use-url-tab'

type Data = OwnerBoard & { all: boolean; branches: { id: string; name: string }[]; canPickAll: boolean; canEditTargets: boolean }

const TONE: Record<string, { box: string; dot: string; label: [string, string] }> = {
  bad: { box: 'border-rose-300 bg-rose-50', dot: 'bg-rose-500', label: ['Needs action', 'محتاج تدخّل'] },
  warn: { box: 'border-amber-300 bg-amber-50', dot: 'bg-amber-500', label: ['Watch it', 'خد بالك'] },
  good: { box: 'border-emerald-200 bg-white', dot: 'bg-emerald-500', label: ['Good', 'كويس'] },
  neutral: { box: 'border-slate-200 bg-white', dot: 'bg-slate-300', label: ['', ''] },
}

function fmt(v: number | null, unit: Tile['unit']) {
  if (v == null) return '—'
  if (unit === 'pct') return `${v}%`
  if (unit === 'money') return Math.round(v).toLocaleString('en-US')
  return String(Math.round(v * 10) / 10)
}

function Change({ t }: { t: Tile }) {
  if (t.change == null) return null
  const up = t.change > 0, flat = t.change === 0
  const good = flat ? null : up === t.higherIsBetter
  const Icon = flat ? Minus : up ? ArrowUpRight : ArrowDownRight
  return (
    <span className={`inline-flex items-center gap-0.5 text-xs font-semibold ${good == null ? 'text-slate-500' : good ? 'text-emerald-700' : 'text-rose-700'}`} dir="ltr">
      <Icon className="h-3.5 w-3.5" />{up ? '+' : ''}{t.change}{t.changeIsPoints ? '' : '%'}
    </span>
  )
}

function TileCard({ t, open, onToggle }: { t: Tile; open: boolean; onToggle: () => void }) {
  const tone = TONE[t.tone]
  const targetPct = t.target && t.value != null ? Math.max(0, Math.min(100, Math.round((t.value / t.target) * 100))) : null
  return (
    <div className={`rounded-2xl border p-3 transition ${tone.box} ${open ? 'col-span-2' : ''}`}>
      <button type="button" onClick={onToggle} className="block w-full text-start">
        <p className="flex items-center gap-1.5 text-xs font-medium text-slate-600"><span className={`h-2 w-2 shrink-0 rounded-full ${tone.dot}`} />{L(t.en, t.ar)}</p>
        <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
          <span className="text-2xl font-bold text-slate-900" dir="ltr">{fmt(t.value, t.unit)}</span>
          {t.unit === 'money' && t.value != null && <span className="text-xs text-slate-500">{L('EGP', 'جنيه')}</span>}
          <Change t={t} />
        </div>
        {t.target != null && (
          <div className="mt-1.5 space-y-0.5">
            <div className="h-1.5 overflow-hidden rounded-full bg-slate-200"><div className={`h-full rounded-full ${t.targetState === 'BEHIND' ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${targetPct ?? 0}%` }} /></div>
            <p className="flex items-center gap-1 text-[11px] text-slate-500"><Target className="h-3 w-3" />{L('target', 'الهدف')} {fmt(t.target, t.unit)}</p>
          </div>
        )}
        {(t.subEn || t.subAr) && <p className="mt-1 line-clamp-2 text-[11px] text-slate-500">{L(t.subEn ?? '', t.subAr ?? '')}</p>}
      </button>
      {open && (
        <div className="mt-2 space-y-1.5 border-t border-slate-200 pt-2 text-sm">
          {t.prev != null && <p className="flex justify-between text-slate-600"><span>{L('Compared with', 'مقارنةً بـ')}</span><b dir="ltr">{fmt(t.prev, t.unit)}</b></p>}
          {t.details?.map((d, i) => <p key={i} className="flex justify-between gap-2 text-slate-700"><span className="truncate">{L(d.en, d.ar)}</span><b className="shrink-0">{d.value}</b></p>)}
          {tone.label[0] && <p className="text-xs font-semibold text-slate-600">{L(tone.label[0], tone.label[1])}</p>}
          <Link href={t.href} className="inline-flex min-h-10 items-center gap-1 rounded-full bg-slate-900 px-3 text-xs font-semibold text-white">{L('Open the details', 'افتح التفاصيل')}<ChevronLeft className="h-3.5 w-3.5 ltr:rotate-180" /></Link>
        </div>
      )}
    </div>
  )
}

export default function OwnerBoardPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [campusId, setCampusId] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const [tab, setTab] = useUrlTab()
  const week = tab === 'week'
  const { data: session } = useSession()
  const { data, isLoading, isFetching, refetch } = useQuery({
    queryKey: ['owner-board', campusId],
    queryFn: () => fetchApi<Data>(`/api/owner-board${campusId ? `?campusId=${campusId}` : ''}`),
    enabled: ready && can('business_growth', 'read'),
    staleTime: 60_000,
  })
  if (ready && !can('business_growth', 'read')) return <AccessDenied title={L('Owner board', 'لوحة المالك')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  if (isLoading || !data) return <PageSkeleton variant="cards" rows={6} />
  const bad = data.tiles.filter((t) => t.tone === 'bad').length, warn = data.tiles.filter((t) => t.tone === 'warn').length
  const title = data.canPickAll ? L('Owner board', 'لوحة المالك') : L('Branch board', 'لوحة الفرع')

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-bold text-slate-900">{title}</h1>
          <p className="text-xs text-slate-500">{L(`${data.today} · ${week ? 'the week' : 'compared with last month'}`, `${data.today} · ${week ? 'لوحة الجمعة: أسبوعك في شاشة' : 'مقارنةً بالشهر اللي فات'}`)}</p>
        </div>
        <button type="button" onClick={() => refetch()} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full border border-slate-200 bg-white" aria-label={L('Refresh', 'تحديث')}><RefreshCw className={`h-4 w-4 ${isFetching ? 'animate-spin' : ''}`} /></button>
      </div>
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {([['month', L('The month', 'الشهر')], ['week', L('The week (Friday board)', 'الأسبوع (لوحة الجمعة)')]] as const).map(([k, label]) => <button key={k} type="button" aria-pressed={week === (k === 'week')} onClick={() => setTab(k)} className={`min-h-11 flex-1 rounded-lg px-2 ${week === (k === 'week') ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}
      </div>
      {(data.branches.length > 1 || data.canPickAll) && (
        <select className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm" value={campusId} onChange={(e) => { setCampusId(e.target.value); setOpen(null) }}>
          {data.canPickAll && <option value="">{L('The whole company', 'الشركة كلها')}</option>}
          {data.branches.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}
        </select>
      )}
      <div className={`rounded-2xl p-3 text-sm font-semibold ${bad ? 'bg-rose-600 text-white' : warn ? 'bg-amber-100 text-amber-900' : 'bg-emerald-50 text-emerald-800'}`}>
        {bad ? L(`${bad} number(s) need action${warn ? ` · ${warn} to watch` : ''} — tap a red one for details.`, `${bad} رقم محتاج تدخّل${warn ? ` · ${warn} خد بالك منهم` : ''} — دوس على الأحمر تشوف التفاصيل.`)
          : warn ? L(`All fine, ${warn} to watch.`, `كله تمام، و${warn} خد بالك منهم.`) : L('All the numbers look good 👏', 'كل الأرقام كويسة 👏')}
      </div>
      <div className="grid grid-cols-2 gap-2 tn-stagger">
        {data.tiles.map((t) => <TileCard key={t.key} t={t} open={open === t.key} onToggle={() => setOpen(open === t.key ? null : t.key)} />)}
      </div>
      {!!data.attention.length && (
        <section className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3">
          <h2 className="text-sm font-bold text-slate-900">{L('Needs your attention', 'محتاج انتباهك')}</h2>
          {data.attention.map((a) => (
            <div key={a.key} className="flex items-center gap-2 text-sm">
              <span className={`h-2 w-2 shrink-0 rounded-full ${a.level === 'bad' ? 'bg-rose-500' : 'bg-amber-500'}`} />
              <span className="min-w-0 flex-1 text-slate-700">{L(a.en, a.ar)}</span>
              {a.href && <Link href={a.href} className="shrink-0 text-xs font-semibold text-indigo-700">{L('Open', 'افتح')}</Link>}
            </div>
          ))}
        </section>
      )}
      {session?.user?.role === 'SUPER_ADMIN' && <OwnerSummaryCard />}
      {data.canEditTargets && <LaunchWatchCard />}
      <div className="flex flex-wrap gap-2 text-sm">
        <Link href="/dashboard/business-growth" className="inline-flex min-h-10 items-center rounded-full border border-slate-200 bg-white px-3 font-medium text-slate-700">📈 {L('Business growth (month by month)', 'تطور البزنس (شهر بشهر)')}</Link>
        {data.canEditTargets && <Link href="/dashboard/business-growth#targets" className="inline-flex min-h-10 items-center rounded-full border border-slate-200 bg-white px-3 font-medium text-slate-700">🎯 {L('Set the targets', 'حدد الأهداف')}</Link>}
      </div>
    </div>
  )
}
