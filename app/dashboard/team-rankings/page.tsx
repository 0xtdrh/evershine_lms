'use client'

/**
 * Owner 4/12 (S300–S303): team rankings of the last finished month + the honour board.
 * Management sees every list; anyone else on the staff sees the honour board and only their own place.
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Award, Building2, GraduationCap, Trophy, Users } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageSkeleton } from '@/components/ui/page-skeleton'

interface Metric { key: string; dir: 'HIGH' | 'LOW'; en: string; ar: string; unit?: string }
interface Ranked { id: string; name: string; campus?: string | null; score: number | null; place: number | null; values: Record<string, number | null>; parts: Record<string, number | null> }
interface Pick { id: string; name: string; campus?: string | null; score?: number | null; points?: number | null }
interface Honour { month: string; employee: Pick | null; instructor: Pick | null; branch: Pick | null }
type Data =
  | { full: true; month: string; honour: Honour; instructors: Ranked[]; staff: { role: string; rows: Ranked[] }[]; branches: Ranked[]; metrics: { instructors: Metric[]; staff: Metric[]; branches: Metric[] }; canExport: boolean }
  | { full: false; month: string; honour: Honour; mine: { kind: 'INSTRUCTOR' | 'STAFF'; me: Ranked | null; of: number }; metrics: { instructors: Metric[]; staff: Metric[] } }

const ROLE: Record<string, [string, string]> = { ADMIN: ['Management', 'الإدارة'], BRANCH_MANAGER: ['Branch managers', 'مديرين الفروع'], SECRETARY: ['Secretaries', 'السكرتارية'], ACCOUNTANT: ['Accountants', 'المحاسبين'], MARKETING: ['Marketing', 'التسويق'] }
const fmt = (v: number | null | undefined, m: Metric) => (v === null || v === undefined ? '—' : `${v.toLocaleString('en-US', { maximumFractionDigits: 1 })}${m.unit === '%' ? '%' : m.unit === 'h' ? L(' h', ' س') : m.unit === '/5' ? '/5' : ''}`)

function HonourCard({ icon, title, who, note }: { icon: React.ReactNode; title: string; who: Pick | null; note?: string }) {
  return (
    <div className="rounded-2xl border border-amber-200 bg-gradient-to-b from-amber-50 to-white p-4 text-center">
      <div className="mx-auto mb-2 flex h-11 w-11 items-center justify-center rounded-full bg-amber-100 text-amber-700">{icon}</div>
      <p className="text-xs font-semibold text-amber-800">{title}</p>
      <p className="mt-1 text-lg font-bold text-slate-900">{who ? who.name : '—'}</p>
      {who?.campus && <p className="text-xs text-slate-500">{who.campus}</p>}
      {note && who && <p className="mt-1 text-xs text-slate-500">{note}</p>}
      {!who && <p className="text-xs text-slate-400">{L('Not enough data this month', 'مفيش بيانات كفاية الشهر ده')}</p>}
    </div>
  )
}

function Board({ rows, metrics }: { rows: Ranked[]; metrics: Metric[] }) {
  const [open, setOpen] = useState<string | null>(null)
  if (!rows.length) return <p className="py-6 text-center text-sm text-slate-500">{L('Nobody to rank yet.', 'لسه مفيش حد يترتّب.')}</p>
  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <button key={r.id} type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="block w-full rounded-2xl border border-slate-200 bg-white p-3 text-start text-sm">
          <div className="flex items-center gap-3">
            <span className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-bold ${r.place && r.place <= 3 ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>{r.place ?? '—'}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-semibold text-slate-900">{r.name}</span>{r.campus && <span className="block truncate text-xs text-slate-500">{r.campus}</span>}</span>
            <span className="shrink-0 text-end"><span className="block font-bold text-indigo-700">{r.score ?? '—'}</span><span className="text-[10px] text-slate-400">{L('of 100', 'من 100')}</span></span>
          </div>
          {open === r.id && (
            <div className="mt-2 grid grid-cols-2 gap-1 border-t border-slate-100 pt-2 text-xs sm:grid-cols-3">
              {metrics.map((m) => <span key={m.key} className="text-slate-600">{L(m.en, m.ar)}: <b className="text-slate-900">{fmt(r.values[m.key], m)}</b></span>)}
            </div>
          )}
        </button>
      ))}
      <p className="text-[11px] text-slate-500">{L('The overall mark = the average of the person\'s places on each number (100 = the best). A missing number is never counted as zero; fewer than 2 numbers = not ranked. Tap a row for the details.', 'الإجمالي = متوسط ترتيب الشخص في كل رقم (100 = الأحسن). الرقم الناقص عمره ما بيتحسب صفر؛ أقل من رقمين = مش مترتّب. دوس على السطر للتفاصيل.')}</p>
    </div>
  )
}

export default function TeamRankingsPage() {
  useI18n()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading, error } = useQuery({ queryKey: ['team-rankings'], queryFn: () => fetchApi<Data>('/api/team-rankings') })
  if (isLoading) return <PageSkeleton variant="list" rows={5} />
  if (error || !data) return <p className="p-4 text-sm text-rose-600">{(error as Error)?.message ?? L('Could not load', 'مقدرناش نحمّل')}</p>
  const tabs: [string, string][] = data.full
    ? [['honour', L('Honour board', 'لوحة التكريم')], ['instructors', L('Instructors', 'المدربين')], ['staff', L('Staff', 'الموظفين')], ['branches', L('Branches', 'الفروع')]]
    : [['honour', L('Honour board', 'لوحة التكريم')], ['mine', L('My place', 'ترتيبي')]]
  const t = tabs.some((x) => x[0] === tab) ? tab! : 'honour'
  const h = data.honour
  const mine = data.full === false ? data.mine : null
  return (
    <div className="mx-auto max-w-3xl space-y-3 p-3 sm:p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <h1 className="text-xl font-bold text-slate-900">{L('Team rankings', 'ترتيب الفريق')}</h1>
          <p className="text-sm text-slate-500">{L(`Month ${data.month} (the last finished month).`, `شهر ${data.month} (آخر شهر خلص).`)}</p>
        </div>
        {data.full && data.canExport && <a href="/api/team-rankings?format=xlsx" className="text-sm text-indigo-600 underline">{L('Excel', 'إكسل')}</a>}
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1">
        {tabs.map(([k, label]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 text-sm ${t === k ? 'bg-white text-slate-900 shadow' : 'text-slate-500'}`}>{label}</button>)}
      </div>
      {t === 'honour' && (
        <div className="grid gap-2 sm:grid-cols-3">
          <HonourCard icon={<Trophy className="h-5 w-5" />} title={L('Employee of the month', 'موظف الشهر')} who={h.employee} note={h.employee?.points != null ? L(`${h.employee.points} task points`, `${h.employee.points} نقطة مهام`) : undefined} />
          <HonourCard icon={<GraduationCap className="h-5 w-5" />} title={L('Instructor of the month', 'مدرب الشهر')} who={h.instructor} />
          {data.full && <HonourCard icon={<Building2 className="h-5 w-5" />} title={L('Branch of the month', 'فرع الشهر')} who={h.branch} />}
        </div>
      )}
      {data.full && t === 'instructors' && <Board rows={data.instructors} metrics={data.metrics.instructors} />}
      {data.full && t === 'branches' && <Board rows={data.branches} metrics={data.metrics.branches} />}
      {data.full && t === 'staff' && (
        <div className="space-y-4">
          {data.staff.filter((g) => g.rows.length).map((g) => (
            <div key={g.role} className="space-y-2"><p className="flex items-center gap-1 text-sm font-semibold text-slate-700"><Users className="h-4 w-4" /> {L(ROLE[g.role]?.[0] ?? g.role, ROLE[g.role]?.[1] ?? g.role)}</p><Board rows={g.rows} metrics={data.metrics.staff} /></div>
          ))}
        </div>
      )}
      {mine && t === 'mine' && (
        <div className="rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          {mine.me?.place ? (
            <>
              <p className="flex items-center gap-2 text-lg font-bold text-slate-900"><Award className="h-5 w-5 text-amber-600" /> {L(`Your place: ${mine.me.place} of ${mine.of}`, `ترتيبك: ${mine.me.place} من ${mine.of}`)}</p>
              <div className="mt-2 grid grid-cols-2 gap-1 text-xs">
                {(mine.kind === 'INSTRUCTOR' ? data.metrics.instructors : data.metrics.staff).map((m) => <span key={m.key} className="text-slate-600">{L(m.en, m.ar)}: <b className="text-slate-900">{fmt(mine.me!.values[m.key], m)}</b></span>)}
              </div>
            </>
          ) : <p className="text-slate-500">{L('Not enough numbers to place you this month.', 'مفيش أرقام كفاية تترتّب بيها الشهر ده.')}</p>}
          <p className="mt-2 text-[11px] text-slate-500">{L('Only you see your place.', 'انت بس اللي بتشوف ترتيبك.')}</p>
        </div>
      )}
    </div>
  )
}
