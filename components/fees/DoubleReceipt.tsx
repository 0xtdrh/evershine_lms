'use client'

/** S1393: the receipt of an invoice that needs no more money — one question, two answers, nothing typed twice. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Wallet } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'

export function DoubleReceipt({ invoiceId, cancelled, declared, proofUrl, child }: { invoiceId: string; cancelled: boolean; declared: number; proofUrl: string | null; child: string }) {
  const qc = useQueryClient()
  const [amount, setAmount] = useState(declared > 0 ? String(declared) : '')
  const n = Number(amount)
  const send = useMutation({
    mutationFn: (action: 'TWICE' | 'SAME') => fetchApi<{ topUpNumber: string | null; balance: number | null }>(`/api/accountant/fees/invoices/${invoiceId}/proof`, { method: 'PATCH', body: JSON.stringify({ action, seenProofUrl: proofUrl ?? undefined, ...(action === 'TWICE' ? { paidAmount: n } : {}) }) }),
    onSuccess: (r, action) => notify.success(action === 'TWICE' ? L(`${n} EGP added to ${child}'s wallet (${r.topUpNumber ?? ''})`, `${n} ج.م دخلوا محفظة ${child} (${r.topUpNumber ?? ''})`) : L('Closed: no money was added', 'اتقفل من غير ما يتضاف فلوس')),
    onError: (e: Error) => notify.error(e.message),
    onSettled: () => { for (const k of ['accountant-pending-proofs', 'screen-numbers', 'today-tasks']) void qc.invalidateQueries({ queryKey: [k] }) },
  })
  return (
    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-3" data-testid="double-receipt">
      <p className="text-sm font-semibold text-amber-900">{cancelled ? L('This invoice was cancelled. Did the money arrive?', 'الفاتورة دي اتلغت. الفلوس وصلت فعلًا؟') : L('This invoice is already paid. Did the family pay twice?', 'الفاتورة دي مدفوعة. العيلة دفعت مرتين؟')}</p>
      <label className="block text-xs text-slate-600">{L('Amount on the receipt (EGP)', 'المبلغ اللي في الإيصال (ج.م)')}
        <Input type="number" min={1} inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-11 bg-white" />
      </label>
      <Button className="h-auto min-h-11 w-full gap-1 whitespace-normal" disabled={!(n > 0) || send.isPending} onClick={() => send.mutate('TWICE')}><Wallet className="h-4 w-4 shrink-0" /> {L('Yes: put it in the wallet', 'أيوه: حطّه في المحفظة')}</Button>
      <Button variant="outline" className="h-auto min-h-11 w-full whitespace-normal" disabled={send.isPending} onClick={() => send.mutate('SAME')}>{cancelled ? L('No, close the receipt', 'لأ، اقفل الإيصال') : L('No, it is the same payment', 'لأ، دي نفس الدفعة')}</Button>
    </div>
  )
}
