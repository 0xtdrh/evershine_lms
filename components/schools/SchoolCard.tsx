'use client'

/** S1726: one school on the board — where it is, what its families did, and the ONE next thing to do. */
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { shortDay } from '@/lib/dates/session-day'
import { StatusPill, type Tone } from '@/components/ui/status-pill'
import { STAGES, STAGE_TEXT, STATE_TEXT, share } from '@/lib/schools/board-rules'
import { ArrowLeft, ArrowRight, CalendarDays, UserRound } from 'lucide-react'
import type { BoardRow } from './board-types'

export const egp = (n: number) => L(`EGP ${Math.round(n).toLocaleString('en-US')}`, `${Math.round(n).toLocaleString('en-US')} ج.م`)
const STAGE_TONE: Record<string, Tone> = { INTERESTED: 'new', TALKING: 'new', WORKSHOP: 'wait', BOOKED: 'wait', OFFER: 'wait', AGREED: 'good', WORKING: 'good' }

/** came → used the code → booked → paid → stayed, each with its share of the one before the money */
export function Funnel({ r }: { r: Pick<BoardRow, 'came' | 'usedCode' | 'booked' | 'paid' | 'stayed' | 'stayedOf'> }) {
  const steps = [
    { k: 'came', n: r.came, t: L('Came', 'حضروا') }, { k: 'code', n: r.usedCode, t: L('Used code', 'بالكود') },
    { k: 'booked', n: r.booked, t: L('Booked', 'حجزوا') }, { k: 'paid', n: r.paid, t: L('Paid', 'دفعوا') },
    { k: 'stayed', n: r.stayed, t: L('Stayed', 'كمّلوا'), none: !r.stayedOf },
  ]
  return (
    <ol className="grid grid-cols-5 gap-1 text-center" data-testid="school-funnel">
      {steps.map((s) => (
        <li key={s.k} className={`rounded-lg px-0.5 py-1.5 ${s.n > 0 ? 'bg-indigo-50' : 'bg-slate-50'}`}>
          <span className={`block text-base font-bold tabular-nums ${s.n > 0 ? 'text-indigo-900' : 'text-slate-400'}`}>{s.none ? '—' : s.n}</span>
          <span className="block text-[11px] text-slate-500">{s.t}</span>
        </li>
      ))}
    </ol>
  )
}

export function StageLine({ stage }: { stage: BoardRow['stage'] }) {
  const at = STAGES.indexOf(stage)
  return <div className="flex gap-1" aria-hidden>{STAGES.map((s, i) => <span key={s} className={`h-1.5 flex-1 rounded-full ${i <= at ? 'bg-indigo-500' : 'bg-slate-200'}`} />)}</div>
}

export function StagePill({ r }: { r: Pick<BoardRow, 'stage' | 'state'> }) {
  const t = r.state === 'OPEN' ? STAGE_TEXT[r.stage] : STATE_TEXT[r.state]
  return <StatusPill tone={r.state === 'OPEN' ? STAGE_TONE[r.stage] : 'off'}>{L(t.en, t.ar)}</StatusPill>
}

export function SchoolCard({ r, onOpen }: { r: BoardRow; onOpen: () => void }) {
  const ar = useI18n().locale === 'ar'
  const Go = ar ? ArrowLeft : ArrowRight
  const paidPct = share(r.paid, Math.max(r.came, r.booked))
  return (
    <button type="button" onClick={onOpen} data-testid="school-card" data-stage={r.stage}
      className={`tn-press flex w-full flex-col gap-2.5 rounded-2xl border bg-white p-3.5 text-start transition hover:border-indigo-300 hover:shadow-sm ${r.step.urgent ? 'border-amber-300' : 'border-slate-200'}`}>
      <div className="flex w-full items-start justify-between gap-2">
        <span className="min-w-0 text-base font-bold leading-snug text-slate-900 [overflow-wrap:anywhere]">{r.name}</span>
        <StagePill r={r} />
      </div>
      <div className="w-full"><StageLine stage={r.stage} /></div>
      <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-slate-500">
        <span>{r.campus ?? L('No branch yet', 'لسه من غير فرع')}</span>
        {r.owner && <span className="inline-flex items-center gap-1"><UserRound className="h-3.5 w-3.5" />{r.owner}</span>}
        {(r.nextWorkshop || r.lastWorkshop) && <span className="inline-flex items-center gap-1"><CalendarDays className="h-3.5 w-3.5" />{r.nextWorkshop ? L(`Workshop ${shortDay(r.nextWorkshop, false)}`, `ورشة ${shortDay(r.nextWorkshop, true)}`) : L(`Last workshop ${shortDay(r.lastWorkshop!, false)}`, `آخر ورشة ${shortDay(r.lastWorkshop!, true)}`)}</span>}
      </div>
      {(r.came > 0 || r.usedCode > 0 || r.booked > 0) && <div className="w-full"><Funnel r={r} /></div>}
      <div className="flex w-full flex-wrap items-center gap-2 text-xs">
        {r.worth?.level === 'YES' && <StatusPill tone="good">{L('Worth a contract', 'تستاهل عقد')}{paidPct != null ? ` · ${paidPct}%` : ''}</StatusPill>}
        {r.worth?.level === 'CLOSE' && <StatusPill tone="wait">{L(`${r.worth.need} more to pay`, `ناقص ${arCount(r.worth.need, AR_NOUN.child)} يدفعوا`)}</StatusPill>}
        {r.partner && r.partner.groups > 0 && <StatusPill tone="neutral">{L(`${r.partner.children} children in ${r.partner.groups} group(s)`, `${arCount(r.partner.children, AR_NOUN.child)} في ${arCount(r.partner.groups, AR_NOUN.group)}`)}</StatusPill>}
        {r.partner?.happyPct != null && <StatusPill tone={r.partner.happyPct >= 70 ? 'good' : 'wait'}>😀 {r.partner.happyPct}%</StatusPill>}
        {r.money && (r.money.income !== 0 || r.money.cost !== 0) && <StatusPill tone={r.money.net >= 0 ? 'good' : 'bad'}>{L('Net', 'الصافي')} {egp(r.money.net)}</StatusPill>}
      </div>
      <div className={`mt-auto flex w-full items-center justify-between gap-2 rounded-xl px-3 py-2 text-sm font-medium ${r.step.urgent ? 'bg-amber-50 text-amber-900' : 'bg-slate-50 text-slate-600'}`}>
        <span>{L(r.step.en, r.step.ar)}</span><Go className="h-4 w-4 shrink-0" />
      </div>
    </button>
  )
}
