'use client'

/**
 * S640 «next month's money» (owner 9/12): one small card per child whose «continuing?» question is open — the estimate,
 * what the wallet covers, what is left and when the next month starts. Parent home + student dashboard. Nothing shown
 * when there is no open question (so it appears about a week before the month ends).
 */

import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { CalendarClock } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'

interface Line { name: string; amount: number }
interface Row {
  studentId: string; group: string; renewal: 'PENDING' | 'YES'; startsOn: string | null
  price: number; discounts: Line[]; discount: number; fees: Line[]; total: number; wallet: number; covered: number; toPay: number
}

const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${L('EGP', 'ج.م')}`
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Africa/Cairo' })

export function NextMonthCard({ names, compact = false }: { names?: Record<string, string>; compact?: boolean }) {
  useI18n()
  const { data } = useQuery({ queryKey: ['next-month'], queryFn: () => fetchApi<Row[]>('/api/guardian-portal/next-month'), staleTime: 300_000 })
  if (!data?.length) return null
  return (
    <section className="space-y-2" data-testid="next-month">
      {data.map((r) => {
        const who = names?.[r.studentId]
        return (
          <div key={r.studentId + r.group} className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="next-month-card">
            <div className="flex items-center gap-2 font-semibold text-slate-900">
              <CalendarClock className="h-5 w-5 text-sky-700" aria-hidden />
              {who ? L(`Next month — ${who}`, `الشهر الجاي — ${who}`) : L('Next month', 'الشهر الجاي')}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">{r.group}{r.startsOn ? ` · ${L('starts', 'يبدأ')} ${day(r.startsOn)}` : ''}</p>
            {!compact && (
              <dl className="mt-3 space-y-1 text-sm">
                <div className="flex justify-between"><dt className="text-slate-600">{L('Group price', 'سعر الجروب')}</dt><dd>{egp(r.price)}</dd></div>
                {r.discounts.map((d) => <div key={d.name} className="flex justify-between text-emerald-700"><dt>{d.name}</dt><dd>− {egp(d.amount)}</dd></div>)}
                {r.fees.map((f) => <div key={f.name} className="flex justify-between"><dt className="text-slate-600">{f.name}</dt><dd>+ {egp(f.amount)}</dd></div>)}
                {r.covered > 0 && <div className="flex justify-between text-sky-700"><dt>{L('Your wallet covers', 'المحفظة هتغطي')}</dt><dd>− {egp(r.covered)}</dd></div>}
              </dl>
            )}
            <div className="mt-2 flex items-baseline justify-between border-t border-slate-100 pt-2">
              <span className="text-sm font-semibold text-slate-700">{L('Left to pay', 'المطلوب منك')}</span>
              <span className="text-lg font-bold text-slate-900" data-testid="next-month-topay">{egp(r.toPay)}</span>
            </div>
            {r.renewal === 'PENDING' && <p className="mt-1 text-xs text-amber-700">{L('You have not said yet if the child continues.', 'لسه ماقلتش هيكمّل ولا لأ.')}</p>}
            <div className="mt-2 flex items-center justify-between gap-2">
              <span className="text-[11px] text-slate-400">{L('An estimate — the real invoice comes with the first session.', 'تقديري — الفاتورة الحقيقية بتطلع مع أول حصة.')}</span>
              {r.toPay > 0 && <Link href="/dashboard/fees" className="shrink-0 rounded-lg px-2 py-1 text-sm font-semibold text-sky-700">{L('Pay early', 'ادفع بدري')}</Link>}
            </div>
          </div>
        )
      })}
    </section>
  )
}
