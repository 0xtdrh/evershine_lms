'use client'

/**
 * «أولادي» piece 2 (owner 9/12, mockup v2): the child shows ONCE — photo, name, course · level, one plain status line (S605)
 * and one money line (S613). Data = the parent home request (one cached call, X13 areas already applied on the server).
 */

import Link from 'next/link'
import { Thumb } from '@/components/ui/thumb'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

export interface ChildKid {
  id: string; firstName: string; photo: string | null; girl?: boolean; age: number | null; course: string | null; level: string | null
  month: { now: number; of: number | null } | null; cycle: { held: number; per: number; remaining: number } | null
  /** C03 (11/12): only a recorded course — no sessions, attendance or «change the time» */
  recordedOnly?: boolean
  next: { date: string; time: string; mode: string; course: string | null } | null
  waiting: { state: string; expectedStartDate: string | null } | null
  attendancePct: number | null; stamps: number; homeworkOpen: number; newStamps: number
  school: string | null; schoolGrade: string | null
  due: number | null; dueLate: boolean; payInvoiceId: string | null; absentMonth: number
  areas: { money: boolean; learning: boolean; media: boolean; requests: boolean }
  status: { tone: 'good' | 'warn' | 'bad' | 'info'; en: string; ar: string }
  tip: { en: string; ar: string } | null
  pause: { state: string; until: string | null; started: boolean } | null
}

const TONE = { good: 'bg-emerald-50 text-emerald-800', warn: 'bg-amber-50 text-amber-800', bad: 'bg-rose-50 text-rose-800', info: 'bg-sky-50 text-sky-800' } as const

export function ChildCard({ k }: { k: ChildKid }) {
  const pct = k.cycle && k.cycle.per ? Math.min(100, Math.round((k.cycle.held / k.cycle.per) * 100)) : null
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3" data-testid="child-card">
      <div className="flex items-center gap-3">
        {k.photo
          // eslint-disable-next-line @next/next/no-img-element
          ? <Thumb src={k.photo} size={44} alt="" className="h-11 w-11 rounded-full object-cover" />
          : <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-sky-100 text-lg font-bold text-sky-800">{k.firstName.slice(0, 1)}</div>}
        <div className="min-w-0">
          <p className="truncate text-base font-bold text-slate-900"><bdi>{k.firstName}</bdi>{k.age ? <span className="text-sm font-normal text-slate-500"> · {L(`${k.age} yrs`, arCount(k.age, AR_NOUN.year))}</span> : null}</p>
          <p className="truncate text-xs text-slate-500">
            {k.course ? `${k.course}${k.level ? ` · ${k.level}` : ''}` : L('Not in a group now', 'مش في جروب دلوقتي')}
            {k.month?.of && k.month.of > 1 ? ` · ${L(`month ${k.month.now} of ${k.month.of}`, `الشهر ${k.month.now} من ${k.month.of}`)}` : ''}
          </p>
        </div>
      </div>
      <p data-testid="child-status" className={`mt-2 rounded-xl px-3 py-1.5 text-sm font-medium ${TONE[k.status.tone]}`}>{L(k.status.en, k.status.ar)}</p>
      {pct != null && (
        <div className="mt-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-sky-500" style={{ width: `${pct}%` }} /></div>
          <p className="mt-1 text-[11px] text-slate-500">{k.cycle!.remaining > 0
            ? L(`${k.cycle!.remaining} session(s) left this month (${k.cycle!.held} of ${k.cycle!.per})`, `فاضل ${arCount(k.cycle!.remaining, AR_NOUN.session)} في الشهر ده (${k.cycle!.held} من ${k.cycle!.per})`)
            : L('This month’s sessions are done', 'حصص الشهر ده خلصت')}</p>
        </div>
      )}
      {/* S613: the child's money in one line; the details stay in «الفلوس». Hidden when the branch hid money from this parent (X13). */}
      {k.areas.money && k.course && k.due != null && (
        <div className="mt-2 flex min-h-10 items-center justify-between gap-2 border-t border-slate-100 pt-2 text-sm" data-testid="child-money">
          <span className="text-slate-600">{L('This month’s fees', 'مصاريف الشهر')}</span>
          {k.due > 0
            ? <span className="flex items-center gap-2">
                <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${k.dueLate ? 'bg-rose-50 text-rose-700' : 'bg-amber-50 text-amber-800'}`}>{L(`${k.due} EGP due`, `${k.girl ? 'عليها' : 'عليه'} ${k.due} ج.م`)}</span>
                {k.payInvoiceId && <Link href={`/dashboard/fees/${k.payInvoiceId}`} className="inline-flex min-h-9 items-center rounded-lg bg-slate-900 px-3 text-xs font-semibold text-white">{L('Pay', 'ادفع')}</Link>}
              </span>
            : <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{L('Paid', 'مدفوع')}</span>}
        </div>
      )}
    </section>
  )
}
