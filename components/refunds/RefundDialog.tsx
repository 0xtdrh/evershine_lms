'use client'

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import { Loader2 } from 'lucide-react'
import { egp } from '@/lib/i18n/money'
import { L } from '@/lib/i18n/client'

interface Suggestion {
  allowed: boolean
  netPaid: number
  perSession: number
  sessionsCounted: number
  sessionsInCycle: number | null
  basis: 'ATTENDED' | 'HELD' | 'OPENED'
  deduction: number
  adminFee: number
  suggested: number
  pending: number
  maxRefundable: number
  /** S973 */
  hasGroup?: boolean
  closesLessons?: boolean
}

const money = (n: number) => egp(n)

/** Refund for one invoice: the system suggests the amount, staff confirm. */
export function RefundDialog({ invoiceId, open, onOpenChange }: { invoiceId: string; open: boolean; onOpenChange: (o: boolean) => void }) {
  const router = useRouter()
  const qc = useQueryClient()
  const { data: s, isLoading } = useQuery({
    queryKey: ['refund-suggest', invoiceId],
    queryFn: () => fetchApi<Suggestion>(`/api/refunds/suggest?invoiceId=${invoiceId}`),
    enabled: open,
  })
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState<'CASH' | 'WALLET'>('WALLET')
  const [payout, setPayout] = useState('Cash')
  const [withdraw, setWithdraw] = useState(false) // fixes 15/11 (I01): never ticked by itself
  const [reason, setReason] = useState('')
  useEffect(() => { if (s) setAmount(String(s.suggested)) }, [s])

  const send = useMutation({
    mutationFn: () =>
      fetchApi<{ refundId: string; status: string; refundNumber: string | null }>('/api/refunds', {
        method: 'POST',
        body: JSON.stringify({
          invoiceId,
          amount: Number(amount),
          method,
          payoutMethod: method === 'CASH' ? payout : null,
          reason: reason.trim() || null,
          withdrawStudent: withdraw,
        }),
      }),
    onSuccess: (r) => {
      qc.invalidateQueries()
      onOpenChange(false)
      if (r.status === 'APPROVED') {
        notify.success(L(`Refund ${r.refundNumber} done`, `الاسترداد ${r.refundNumber} اتعمل`))
        router.push(`/refunds/${r.refundId}`)
      } else {
        notify.success(L('Refund sent for approval', 'الاسترداد اتبعت للموافقة'), { description: L('Another person approves it on the Refunds page.', 'حد تاني هيوافق عليه من صفحة الاسترداد.') })
      }
    },
    onError: (err: Error) => notify.error(err.message || L('Could not create the refund', 'الاسترداد ماتعملش')),
  })

  const n = Number(amount)
  const valid = s?.allowed && n > 0 && n <= (s?.maxRefundable ?? 0) && (method === 'WALLET' || !!payout)

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>{L('Refund', 'استرداد')}</DialogTitle>
          <DialogDescription>{L("Money back, or credit in the student's wallet for the next invoices.", 'فلوس ترجع، أو رصيد في محفظة الطالب للفواتير الجاية.')}</DialogDescription>
        </DialogHeader>
        {isLoading || !s ? (
          <p className="text-sm text-muted-foreground">{L('Calculating…', 'بيحسب…')}</p>
        ) : !s.allowed ? (
          <p className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
            {s.hasGroup === false ? L('Your refund rules do not allow giving this fee back (Refunds › Rules).', 'قواعد الاسترداد عندك مابتسمحش بترجيع الرسم ده (الاسترداد › القواعد).') : L('Refunds are not allowed for this group (Refunds › Rules).', 'الاسترداد مش مسموح في الجروب ده (الاسترداد › القواعد).')}
          </p>
        ) : (
          <div className="space-y-3 text-sm">
            <div className="space-y-1 rounded-lg border bg-muted/30 p-3">
              <div className="flex justify-between"><span>{L('Paid on this invoice', 'المدفوع على الفاتورة دي')}</span><span className="font-mono">{money(s.netPaid)}</span></div>
              {s.hasGroup !== false && <div className="flex justify-between">
                <span>
                  {L(`${s.sessionsCounted} session(s)`, arCount(s.sessionsCounted, AR_NOUN.session))} {s.basis === 'OPENED' ? L('lesson(s) opened', 'درس اتفتح') : s.basis === 'HELD' ? L('held', 'اتعملت') : L('attended', 'حضرها')}
                  {s.sessionsInCycle ? ` × ${money(s.perSession)}` : ''}
                </span>
                <span className="font-mono">- {money(s.deduction)}</span>
              </div>}
              <div className="flex justify-between"><span>{L('Admin fee', 'مصاريف إدارية')}</span><span className="font-mono">- {money(s.adminFee)}</span></div>
              <div className="flex justify-between border-t pt-1 font-semibold"><span>{L('Suggested', 'المقترح')}</span><span className="font-mono">{money(s.suggested)}</span></div>
              {s.pending > 0 && <p className="text-xs text-amber-700">{money(s.pending)} {L('already waiting for approval on this invoice.', 'مستني موافقة على الفاتورة دي.')}</p>}
            </div>
            <div className="space-y-1">
              <Label>{L('Amount to refund (max', 'المبلغ المسترد (أقصى')} {money(s.maxRefundable)})</Label>
              <Input type="number" min={0} max={s.maxRefundable} value={amount} onChange={(e) => setAmount(e.target.value)} />
              {n > s.maxRefundable && <p className="text-xs font-semibold text-rose-700">{L(`More than can be refunded — at most ${money(s.maxRefundable)}.`, `أكتر من المسموح يترجع — أقصى حاجة ${money(s.maxRefundable)}.`)}</p>}
            </div>
            <div className="space-y-1">
              <Label>{L('How', 'إزاي')}</Label>
              <div className="flex flex-wrap gap-4">
                <label className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${method === 'WALLET' ? 'border-violet-300 bg-violet-50 text-violet-800' : 'border-transparent'}`}><input type="radio" checked={method === 'WALLET'} onChange={() => setMethod('WALLET')} /> {L('Credit in the student wallet', 'رصيد في محفظة الطالب')}</label>
                <label className={`flex items-center gap-2 rounded-lg border px-2 py-1 ${method === 'CASH' ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-transparent'}`}><input type="radio" checked={method === 'CASH'} onChange={() => setMethod('CASH')} /> {L('Give the money back', 'رجّع الفلوس')}</label>
              </div>
            </div>
            {method === 'CASH' && (
              <div className="space-y-1">
                <Label>{L('Given back by', 'اترجعت عن طريق')}</Label>
                <PaymentMethodSelect value={payout} onValueChange={setPayout} />
              </div>
            )}
            {s.closesLessons && <p data-testid="refund-closes" className="rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs text-amber-900">{L('This is the platform fee: once it is given back, the student’s lessons close until it is paid again or its period ends. The family is told.', 'دي رسوم المنصة: أول ما ترجع، دروس الطالب بتقفل لحد ما تتدفع تاني أو مدتها تخلص. والعيلة بتتبلّغ.')}</p>}
            {s.hasGroup !== false && <label className="flex items-center gap-2">
              <input type="checkbox" checked={withdraw} onChange={(e) => setWithdraw(e.target.checked)} />
              {L('Also remove the student from this group', 'وشيل الطالب من الجروب ده كمان')}
            </label>}
            <div className="space-y-1">
              <Label>{L('Reason', 'السبب')}</Label>
              <Textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onOpenChange(false)}>{L('Cancel', 'إلغاء')}</Button>
              <Button onClick={() => send.mutate()} disabled={!valid || send.isPending}>
                {send.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} {L('Refund', 'استرداد')} {n > 0 ? money(n) : ''}
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
