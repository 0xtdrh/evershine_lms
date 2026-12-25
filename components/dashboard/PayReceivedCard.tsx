'use client'
/** S2421 (owner 24/12): «Did you receive it?» — my paid salaries waiting for «received» (shown only when there is one). */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HandCoins } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { payMonthName } from '@/lib/i18n/labels'

interface Row { id: string; month: string; amount: number; paidOn: string | null; how: string | null }

export function PayReceivedCard() {
  useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pay-received'], queryFn: () => fetchApi<Row[]>('/api/me/pay-received'), staleTime: 60_000 })
  const m = useMutation({
    mutationFn: (id: string) => fetchApi('/api/me/pay-received', { method: 'POST', body: JSON.stringify({ id }) }),
    onSuccess: () => { notify.success(L('Thank you — the accounts team was told', 'شكراً — الحسابات اتبلّغت')); qc.invalidateQueries({ queryKey: ['pay-received'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!q.data?.length) return null
  return (
    <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3" data-testid="pay-received">
      <h3 className="flex items-center gap-2 text-sm font-bold text-emerald-900"><HandCoins className="h-4 w-4" />{L('Did you receive it?', 'استلمت؟')}</h3>
      <ul className="mt-2 space-y-2">
        {q.data.map((r) => (
          <li key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-2 text-sm">
            <span><b>{L(payMonthName(r.month, 'en'), payMonthName(r.month, 'ar'))}</b> · <span className="tabular-nums">{r.amount.toLocaleString('en-US')}</span> {L('EGP', 'جنيه')}{r.how ? ` · ${r.how}` : ''}</span>
            <Button size="sm" className="h-9" disabled={m.isPending} onClick={() => m.mutate(r.id)}>{L('I received it', 'استلمت')}</Button>
          </li>
        ))}
      </ul>
    </section>
  )
}
