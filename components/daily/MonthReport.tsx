'use client'

/** N2: the brain-gym monthly report (the child compared with itself; a child not in a course gets what a course gives him + the placement test) */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { monthName } from '@/lib/month-close/rules'

type R = null | { ym: string; days: number; games: number; pct: number; enrolled: boolean; focusNames: [string, string][]; benefits: [string, string][]; test: { slug: string; titleAr: string; titleEn: string } | null }
const prevYm = (ym: string, n: number) => { const d = new Date(`${ym}-01T00:00:00Z`); d.setUTCMonth(d.getUTCMonth() - n); return d.toISOString().slice(0, 7) }

export function MonthReport({ studentId }: { studentId?: string }) {
  const [back, setBack] = useState(1)
  const now = new Date().toISOString().slice(0, 7)
  const ym = prevYm(now, back)
  const { data } = useQuery({ queryKey: ['daily-report', studentId ?? 'me', ym], queryFn: () => fetchApi<R>(`/api/daily/report?ym=${ym}${studentId ? `&studentId=${studentId}` : ''}`), retry: false })
  if (!data) return null
  return (
    <section className="space-y-2 rounded-3xl border bg-white p-4 text-sm" data-testid="daily-report">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">{L('Monthly report', 'تقرير الشهر')} <span className="text-xs text-slate-500">{/* S2143 (22/12): «نوفمبر 2026», not «2026-11» */}{L(monthName(data.ym, 'en'), monthName(data.ym, 'ar'))}</span></h2>
        <span className="flex gap-1"><button type="button" onClick={() => setBack(back + 1)} disabled={back >= 12} className="h-8 rounded-lg border px-2 text-xs">{L('Older', 'أقدم')}</button>
          <button type="button" onClick={() => setBack(Math.max(0, back - 1))} disabled={back === 0} className="h-8 rounded-lg border px-2 text-xs disabled:opacity-40">{L('Newer', 'أحدث')}</button></span>
      </div>
      {data.games === 0 ? <p className="text-slate-500">{L('No games that month.', 'مفيش ألعاب الشهر ده.')}</p> : (<>
        <div className="grid grid-cols-3 gap-2 text-center">
          <div className="rounded-xl bg-indigo-50 p-2"><b className="block text-lg">{data.days}</b><span className="text-xs">{L('days', 'يوم')}</span></div>
          <div className="rounded-xl bg-indigo-50 p-2"><b className="block text-lg">{data.games}</b><span className="text-xs">{L('games', 'لعبة')}</span></div>
          <div className="rounded-xl bg-indigo-50 p-2"><b className="block text-lg" dir="ltr">{data.pct}%</b><span className="text-xs">{L('right', 'صح')}</span></div>
        </div>
        {data.focusNames.length > 0 && <p>🎯 {L(`Next month we work on: ${data.focusNames.map((x) => x[0]).join(' and ')}`, `الشهر الجاي هنركز على: ${data.focusNames.map((x) => x[1]).join(' و')}`)}</p>}
      </>)}
      {!data.enrolled && data.benefits.length > 0 && <div className="rounded-xl bg-amber-50 p-2"><p className="font-semibold">{L('Where these skills lead', 'المهارات دي توصّله لفين')}</p><ul className="list-disc ps-5">{data.benefits.map((b, i) => <li key={i}>{L(b[0], b[1])}</li>)}</ul></div>}
      {!data.enrolled && data.test && <a href={`/t/${data.test.slug}`} className="block rounded-xl bg-slate-900 p-3 text-center font-bold text-white" data-testid="daily-report-test">{L('Free placement test — which track fits?', 'اختبار تحديد المسار المجاني — أنهي مسار يناسبه؟')}</a>}
    </section>
  )
}
