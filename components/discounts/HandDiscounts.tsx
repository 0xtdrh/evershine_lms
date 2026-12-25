'use client'

/** S2670 (owner 25/12): discounts above the limit typed on an invoice — a manager says yes or no. */
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { isStopManager as isManager } from '@/lib/students/stop-rules'
import { Button } from '@/components/ui/button'
import { ask, askText } from '@/components/ui/confirm-dialog'

interface Row { id: string; kind: string; studentId: string; child: string; invoice: string | null; subtotal: number; discount: number; percent: number; notes: string | null; by: string; at: string }
const egp = (n: number) => `${n.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`

export function HandDiscounts() {
  const { role } = useMyPermissions()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['discount-approvals'], queryFn: () => fetchApi<Row[]>('/api/discount-approvals'), enabled: isManager(role), retry: false })
  const act = useMutation({
    mutationFn: (v: { id: string; yes: boolean; note?: string }) => fetchApi('/api/discount-approvals', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: (_d, v) => { notify.success(v.yes ? L('Approved: the invoice is ready', 'اتوافق عليه، والفاتورة جاهزة') : L('Refused', 'اترفض')); qc.invalidateQueries() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null
  return (
    <section className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm" data-testid="hand-discounts">
      <h2 className="font-bold text-amber-950">{L('Discounts waiting for you', 'خصومات مستنية موافقتك')} ({data.length})</h2>
      {data.map((r) => (
        <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-white p-3">
          <span className="min-w-0">
            <Link href={`/dashboard/students/${r.studentId}`} className="font-semibold text-slate-900 underline-offset-2 hover:underline">{r.child}</Link>
            <span className="block text-slate-700">{L(`${egp(r.discount)} off ${egp(r.subtotal)} (${r.percent}%), the family pays ${egp(r.subtotal - r.discount)}`, `خصم ${egp(r.discount)} من ${egp(r.subtotal)} (${r.percent}%)، والأسرة تدفع ${egp(r.subtotal - r.discount)}`)}</span>
            <span className="block text-xs text-slate-500">{r.invoice ? `${L('Change of', 'تعديل')} ${r.invoice} · ` : ''}{L('typed by', 'كتبه')} {r.by}{r.notes ? ` · ${r.notes}` : ''}</span>
          </span>
          <span className="flex gap-2">
            <Button size="sm" className="min-h-10" disabled={act.isPending} data-testid="discount-yes" onClick={async () => { if (await ask(L(`Approve ${r.percent}% off for ${r.child}?`, `توافق على خصم ${r.percent}% لـ${r.child}؟`))) act.mutate({ id: r.id, yes: true }) }}>{L('Approve', 'وافق')}</Button>
            <Button size="sm" variant="outline" className="min-h-10" disabled={act.isPending} data-testid="discount-no" onClick={async () => { const note = await askText(L('Why not? (the one who typed it sees it)', 'ليه لأ؟ (اللي كتبه هيشوفها)'), { yes: L('Refuse', 'ارفض'), danger: true }); if (note !== null) act.mutate({ id: r.id, yes: false, note }) }}>{L('Refuse', 'ارفض')}</Button>
          </span>
        </div>
      ))}
    </section>
  )
}
