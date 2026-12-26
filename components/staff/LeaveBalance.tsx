'use client'

/** S2731: my balance above the leave form, and what the person who decides needs beside a request. */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import type { Balance } from '@/lib/leaves/balance-rules'
import type { leaveFacts } from '@/lib/leaves/balance'

const days = (n: number) => L(`${n} day(s)`, arCount(n, AR_NOUN.day))
export function MyBalance() {
  useI18n()
  const b = useQuery({ queryKey: ['leave-settings', 'me'], queryFn: () => fetchApi<{ me: Balance | null }>('/api/leaves/settings?me=1') }).data?.me
  if (!b) return null
  return <p className={`mb-3 rounded-xl px-3 py-2 text-sm ${b.left <= 0 ? 'bg-amber-50 text-amber-900' : 'bg-sky-50 text-sky-900'}`} data-testid="my-balance"><b>{b.left < 0 ? L(`${-b.left} day(s) over your balance`, `زيادة عن رصيدك ${arCount(-b.left, AR_NOUN.day)}`) : L(`Left: ${days(b.left)}`, `فاضلك ${days(b.left)}`)}</b> {L(`of ${b.allowance} in ${b.year}`, `من ${b.allowance} في ${b.year}`)}{b.waiting ? L(` (${b.waiting} waiting)`, ` (منهم ${b.waiting} مستنيين موافقة)`) : ''}</p>
}

type Facts = NonNullable<Awaited<ReturnType<typeof leaveFacts>>>
export function LeaveFacts({ id }: { id: string }) {
  useI18n()
  const { data: f } = useQuery({ queryKey: ['leave-facts', id], queryFn: () => fetchApi<Facts | null>(`/api/leaves/${id}/facts`) })
  if (!f) return null
  const row = (t: string, bad = false) => <li className={bad ? 'font-semibold text-rose-700' : 'text-slate-700'}>{t}</li>
  return (
    <ul className="mt-2 list-disc space-y-0.5 border-t border-slate-100 pt-2 ps-5 text-xs" data-testid="leave-facts">
      {row(f.counted ? L(`Takes ${days(f.days)} of the balance`, `بتاخد ${days(f.days)} من الرصيد`) : L(`${days(f.days)}, not taken from the balance`, `${days(f.days)}، مابتتخصمش من الرصيد`))}
      {row(f.balance.left < 0 ? L(`After it: ${-f.balance.left} over`, `بعدها هيبقى زيادة عن رصيده ${arCount(-f.balance.left, AR_NOUN.day)}`) : L(`After it: ${days(f.balance.left)} left`, `بعدها فاضله ${days(f.balance.left)}`), f.balance.left < 0)}
      {f.sameJob.map((o) => <li key={o.name + o.from} className="font-semibold text-rose-700">{L(`${o.name} (same job) is away too: ${o.from} – ${o.to}`, `${o.name} (نفس الشغل) إجازة برضه: ${o.from} ← ${o.to}`)}</li>)}
      {row(f.deputy ? L(`Stand-in: ${f.deputy}`, `النايب: ${f.deputy}`) : L('No stand-in chosen', 'مفيش نايب متحدد'), !f.deputy)}
    </ul>
  )
}
