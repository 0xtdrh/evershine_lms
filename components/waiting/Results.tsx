'use client'

/**
 * «النتايج» (docs/design-waiting-list.md, batch 5): for managers — how many got a seat and after how long, why families leave,
 * how they answer an offer, and who will want a seat next month.
 */

import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { RESULT_DAYS } from '@/lib/waiting/follow-rules'
import { leaveText } from '@/lib/waiting/rules'
import type { WaitingResults } from '@/lib/waiting/results'
import { daysText } from './ChildrenList'

const box = 'space-y-3 rounded-2xl border border-slate-200 bg-white p-4'
const SPAN: Record<(typeof RESULT_DAYS)[number], () => string> = {
  30: () => L('Last 30 days', 'آخر 30 يوم'), 90: () => L('Last 3 months', 'آخر 3 شهور'), 180: () => L('Last 6 months', 'آخر 6 شهور'), 365: () => L('Last year', 'آخر سنة'),
}

function Figure({ value, label, note }: { value: React.ReactNode; label: string; note?: string }) {
  return <div className="rounded-xl bg-slate-50 p-3"><p className="text-2xl font-bold">{value}</p><p className="text-sm font-medium">{label}</p>{note && <p className="text-xs text-slate-500">{note}</p>}</div>
}

export function Results({ campusId }: { campusId: string }) {
  useI18n()
  const [days, setDays] = useState<number>(90)
  const r = useQuery({ queryKey: ['waiting-results', days, campusId], queryFn: () => fetchApi<WaitingResults>(`/api/waiting-list/results?days=${days}${campusId ? `&campusId=${campusId}` : ''}`) })
  const d = r.data
  const most = Math.max(1, ...(d?.reasons.map((x) => x.count) ?? []))
  const answered = d ? d.offers.taken + d.offers.refused + d.offers.missed : 0
  return (
    <div className="space-y-4" data-testid="waiting-results">
      <select aria-label={L('Period', 'المدة')} className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm sm:w-56" value={days} onChange={(e) => setDays(Number(e.target.value))}>
        {RESULT_DAYS.map((n) => <option key={n} value={n}>{SPAN[n]()}</option>)}
      </select>
      {r.isError ? <p className="text-sm text-red-600">{(r.error as Error).message}</p> : !d ? <PageSkeleton variant="list" rows={4} title={false} /> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Figure value={d.joined} label={L('Joined the list', 'دخلوا القايمة')} />
            <Figure value={d.placed} label={L('Got a seat', 'خدوا مكان')} note={d.placedPct === null ? undefined : L(`${d.placedPct}% of the waits that ended`, `${d.placedPct}% من اللي انتظارهم خلص`)} />
            <Figure value={d.avgDays === null ? '—' : daysText(d.avgDays)} label={L('Average wait for a seat', 'متوسط الانتظار لحد المكان')} />
            <Figure value={d.left} label={L('Left without a seat', 'خرجوا من غير مكان')} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={box}>
              <h3 className="font-semibold">{L('Why they left', 'خرجوا ليه')}</h3>
              {!d.reasons.length ? <p className="text-sm text-slate-600">{L('Nobody left in this period.', 'مفيش حد خرج في المدة دي.')}</p> : (
                <ul className="space-y-2">
                  {d.reasons.map((x) => {
                    const t = leaveText(x.reason)
                    return (
                      <li key={x.reason ?? '-'} className="space-y-1 text-sm">
                        <div className="flex justify-between"><span>{t ? L(t[0], t[1]) : L('No reason written', 'من غير سبب مكتوب')}</span><strong>{x.count}</strong></div>
                        <div className="h-2 rounded-full bg-slate-100"><div className="h-full rounded-full bg-slate-500" style={{ width: `${(x.count / most) * 100}%` }} /></div>
                      </li>
                    )
                  })}
                </ul>
              )}
            </section>
            <section className={box}>
              <h3 className="font-semibold">{L('Offers of a seat', 'عروض الأماكن')}</h3>
              {!d.offers.made && !answered ? <p className="text-sm text-slate-600">{L('No seat was offered in this period.', 'مفيش مكان اتعرض في المدة دي.')}</p> : (
                <dl className="grid grid-cols-2 gap-2 text-sm">
                  {([[L('Offered', 'اتعرض'), d.offers.made], [L('Taken', 'اتاخد'), d.offers.taken], [L('Refused', 'اترفض'), d.offers.refused], [L('No answer', 'من غير رد'), d.offers.missed]] as const).map(([k, n]) => (
                    <div key={k} className="flex justify-between rounded-lg bg-slate-50 px-3 py-2"><dt>{k}</dt><dd className="font-bold">{n}</dd></div>
                  ))}
                </dl>
              )}
            </section>
          </div>
          <section className={box} data-testid="waiting-soon">
            <div><h3 className="font-semibold">{L('Expected next month', 'متوقعين الشهر الجاي')}</h3><p className="text-xs text-slate-500">{L('They finish their level within 30 days and will want the next one. Not counted as waiting.', 'بيخلّصوا مستواهم خلال 30 يوم وهيحتاجوا اللي بعده. مش محسوبين في المستنيين.')}</p></div>
            {!d.soon.length ? <p className="text-sm text-slate-600">{L('No group finishes its level in the next 30 days.', 'مفيش جروب بيخلّص مستواه خلال 30 يوم.')}</p> : (
              <ul className="divide-y">
                {d.soon.map((x) => (
                  <li key={`${x.campusId}.${x.levelId}`} className="flex items-center justify-between gap-2 py-2 text-sm">
                    <span className="min-w-0"><span className="block font-medium">{x.course} — {x.level}</span><span className="text-xs text-slate-500">{x.branch}</span></span>
                    <strong className="shrink-0">{L(x.count === 1 ? '1 child' : `${x.count} children`, arCount(x.count, AR_NOUN.child))}</strong>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  )
}
