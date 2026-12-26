'use client'

/**
 * S1719–S1722 + S2464 (owner 21/12 + 24/12, docs/design-loss-alert.md): «the group will lose» in the group screen.
 * The colour (red = loss, yellow = small profit), how many students it needs, what to do, «try another number / price»,
 * «open it anyway» (a manager, with a reason — a warning, never a block) and «make it the minimum to start».
 * Money lines only for people who see company money (the API leaves them out for a branch manager).
 * `compact` = one line for the Students tab, shown only when the group is red / yellow.
 */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { TrendingDown } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { askText } from '@/components/ui/confirm-dialog'
import { L } from '@/lib/i18n/client'

type Loss = {
  flag: 'LOSS' | 'LOW' | 'OK' | 'NONE'; students: number; breakEven: number | null; healthyAt: number | null; lowMarginPct: number; basisMonth: string; whatIf: boolean
  notes: { key: string; en: string; ar: string }[]
  fixes: { key: string; en: string; ar: string; href?: string }[]
  override: { at: string; reason: string | null; students: number | null; by: string | null } | null
  money: { income: number; costs: number; profit: number; margin: number | null; lines: { kind: string; amount: number }[]; price: number; priceToBreakEven: number | null; sessions: number; hours: number } | null
  can: { openAnyway: boolean; setMinimum: boolean }
}
const KIND: Record<string, [string, string]> = { TEACHER: ['Instructor', 'المدرب'], PARTNER: ['Partner share', 'نصيب الشريك'], BRANCH: ['Branch costs', 'مصاريف الفرع'], COMPANY: ['Company costs', 'مصاريف الشركة'] }
const TONE = { LOSS: 'border-rose-200 bg-rose-50 text-rose-900', LOW: 'border-amber-200 bg-amber-50 text-amber-900', OK: 'border-emerald-200 bg-emerald-50 text-emerald-900', NONE: 'border-slate-200 bg-slate-50 text-slate-700' }
const money = (n: number | null | undefined) => (n == null ? '—' : Math.round(n).toLocaleString('en-US'))

function headline(d: Loss) {
  const need = d.breakEven != null ? Math.max(0, d.breakEven - d.students) : null
  if (d.flag === 'NONE') return L('Not enough to tell (no price yet)', 'مش كفاية نحكم (مفيش سعر لسه)')
  if (d.flag === 'OK') return L(`Covers its costs: ${d.students} students (break-even ${d.breakEven ?? '—'})`, `بيغطي تكلفته: ${d.students} طالب (نقطة التعادل ${d.breakEven ?? '—'})`)
  if (d.breakEven == null) return L(`🔴 With ${d.students} students it loses, and no number of students covers it at this price`, `🔴 بـ ${d.students} طالب هيخسر، ومفيش عدد يغطي التكلفة بالسعر ده`)
  if (d.flag === 'LOSS') return L(`🔴 With ${d.students} students this group will lose — it needs ${d.breakEven}${need ? ` (${need} more)` : ''}`, `🔴 بالعدد ده (${d.students}) الجروب هيخسر — محتاج ${d.breakEven} طالب${need ? ` (${need} كمان)` : ''}`)
  return L(`🟡 Small profit (under ${d.lowMarginPct}%) — ${d.healthyAt ?? '—'} students make it healthy`, `🟡 ربح قليل (أقل من ${d.lowMarginPct}%) — ${d.healthyAt ?? '—'} طالب يخلّوه كويس`)
}

export function GroupLossPanel({ groupId, compact = false }: { groupId: string; compact?: boolean }) {
  const qc = useQueryClient()
  const [students, setStudents] = useState('')
  const [price, setPrice] = useState('')
  const qs = new URLSearchParams({ ...(students ? { students } : {}), ...(price ? { price } : {}) }).toString()
  const { data } = useQuery({ queryKey: ['group-loss', groupId, qs], queryFn: () => fetchApi<Loss>(`/api/groups/${groupId}/loss${qs ? `?${qs}` : ''}`), retry: false, placeholderData: (prev, prevQuery) => (prevQuery?.queryKey[1] === groupId ? prev : undefined) })
  if (!data) return null
  const bad = data.flag === 'LOSS' || data.flag === 'LOW'
  if (compact) return bad && !data.override ? (
    <p className={`rounded-xl border px-3 py-2 text-sm ${TONE[data.flag]}`} data-testid="group-loss-line">{headline(data)} · {L('details in «Money»', 'التفاصيل في «الفلوس»')}</p>
  ) : null

  const post = async (body: unknown, ok: string) => {
    try { await fetchApi(`/api/groups/${groupId}/loss`, { method: 'POST', body: JSON.stringify(body) }); notify.success(ok); void qc.invalidateQueries({ queryKey: ['group-loss', groupId] }); void qc.invalidateQueries({ queryKey: ['group-start', groupId] }) } catch (e) { notify.error((e as Error).message) }
  }
  const openAnyway = async () => {
    const reason = await askText(L('Why open it anyway? (it is recorded with your name)', 'ليه نفتحه برضه؟ (بيتسجل باسمك)'), { min: 3, placeholder: L('e.g. 3 more families promised to come', 'مثلاً 3 عائلات كمان وعدوا ييجوا') })
    if (reason) await post({ action: 'OPEN_ANYWAY', reason }, L('Recorded — the warning stays quiet while the students stay', 'اتسجل — التنبيه هيسكت طول ما العدد ما قلّش'))
  }
  return (
    <section className={`space-y-2 rounded-2xl border p-3 text-sm ${TONE[data.flag]}`} data-testid="group-loss">
      <h3 className="flex items-center gap-2 font-bold"><TrendingDown className="h-4 w-4" /> {L('Will it cover its costs?', 'هيغطي تكلفته؟')}</h3>
      <p className="font-semibold" data-testid="group-loss-headline">{headline(data)}</p>
      {data.override && (
        <p className="text-xs" data-testid="group-loss-override">{L(`Opened anyway by ${data.override.by ?? '—'}: «${data.override.reason ?? ''}» — quiet while it has ${data.override.students} students or more`, `اتفتح برضه بموافقة ${data.override.by ?? '—'}: «${data.override.reason ?? ''}» — التنبيه ساكت طول ما فيه ${data.override.students} طالب أو أكتر`)}</p>
      )}
      {data.fixes.length > 0 && (
        <div>
          <p className="text-xs font-semibold">{L('What can be done', 'ممكن نعمل إيه')}</p>
          <ul className="mt-1 space-y-1" data-testid="group-loss-fixes">
            {data.fixes.map((f, i) => <li key={i} className="flex items-start gap-1.5"><span>•</span>{f.href ? <a href={f.href} className="underline">{L(f.en, f.ar)}</a> : <span>{L(f.en, f.ar)}</span>}</li>)}
          </ul>
        </div>
      )}
      {data.money && (
        <div className="rounded-xl bg-white/70 p-2 text-xs text-slate-700" data-testid="group-loss-money">
          <p>{L(`A month: ${data.money.sessions} sessions · price ${money(data.money.price)} · income ${money(data.money.income)}`, `الشهر: ${data.money.sessions} حصة · السعر ${money(data.money.price)} · الدخل ${money(data.money.income)}`)}</p>
          {data.money.lines.map((l) => <p key={l.kind}>− {L(KIND[l.kind]?.[0] ?? l.kind, KIND[l.kind]?.[1] ?? l.kind)}: {money(l.amount)}</p>)}
          <p className={`font-bold ${data.money.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}`}>{L('Profit', 'الربح')} {money(data.money.profit)}{data.money.margin != null ? ` · ${data.money.margin}%` : ''}</p>
          {data.money.priceToBreakEven != null && data.money.profit < 0 && <p>{L(`Price that covers it with ${data.students}: ${money(data.money.priceToBreakEven)}`, `السعر اللي يغطيه بـ ${data.students} طالب: ${money(data.money.priceToBreakEven)}`)}</p>}
          <p className="mt-1 flex flex-wrap items-center gap-2">
            <span>{L('Try:', 'جرّب:')}</span>
            <label className="flex items-center gap-1">{L('students', 'طلاب')} <input type="number" min={0} value={students} onChange={(e) => setStudents(e.target.value)} className="h-8 w-16 rounded-lg border border-slate-200 px-1" data-testid="group-loss-try-students" /></label>
            <label className="flex items-center gap-1">{L('price', 'سعر')} <input type="number" min={0} value={price} onChange={(e) => setPrice(e.target.value)} className="h-8 w-20 rounded-lg border border-slate-200 px-1" /></label>
            {data.whatIf && <button type="button" className="underline" onClick={() => { setStudents(''); setPrice('') }}>{L('back to now', 'ارجع للحالي')}</button>}
          </p>
        </div>
      )}
      {data.notes.length > 0 && <ul className="space-y-0.5 text-xs opacity-80" data-testid="group-loss-notes">{data.notes.map((n) => <li key={n.key}>⚠ {L(n.en, n.ar)}</li>)}</ul>}
      <p className="text-[11px] opacity-70">{L(`Costs at the rates of ${data.basisMonth} (the profitability page).`, `المصاريف بأسعار شهر ${data.basisMonth} (صفحة الربحية).`)}</p>
      {!data.whatIf && (data.can.openAnyway || (data.can.setMinimum && data.breakEven != null)) && (
        <div className="flex flex-wrap gap-2">
          {data.can.openAnyway && <button type="button" onClick={openAnyway} className="min-h-10 rounded-xl border border-current px-3 text-sm font-semibold" data-testid="group-loss-open-anyway">{L('Open it anyway', 'افتحه برضه')}</button>}
          {data.can.setMinimum && data.breakEven != null && <button type="button" onClick={() => post({ action: 'SET_MINIMUM' }, L(`Minimum to start = ${data.breakEven}`, `أقل عدد للبدء = ${data.breakEven}`))} className="min-h-10 rounded-xl border border-slate-300 bg-white px-3 text-sm text-slate-700" data-testid="group-loss-set-min">{L(`Make ${data.breakEven} the minimum to start`, `خلي ${data.breakEven} أقل عدد للبدء`)}</button>}
        </div>
      )}
    </section>
  )
}
