'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import { WalletLedger, type LedgerRow } from '@/components/wallet/WalletLedger'
import { Wallet, Plus, ArrowRightLeft, Undo2, FileText } from 'lucide-react'
import { egp } from '@/lib/i18n/money'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { L } from '@/lib/i18n/client'

interface WalletData {
  balance: number
  transactions: LedgerRow[]
  siblings?: { id: string; name: string }[]
  minimumTopUp?: number
  withdrawalAllowed?: boolean
  bonusAtRisk?: number
  pendingTopUps?: number
  pendingWithdrawals?: { id: string; amount: number; payoutMethod: string; createdAt: string }[]
}

type Mode = 'topup' | 'transfer' | 'withdraw' | null

/** Student wallet (phase B): every payment passes through it; staff top up, move to a sibling, ask for a withdrawal. */
export function StudentWalletCard({ studentId }: { studentId: string }) {
  const qc = useQueryClient()
  const { data: session } = useSession()
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  const canTopUp = !!perms?.permissions?.wallet?.includes('create')
  const { data, error } = useQuery({
    queryKey: ['wallet', studentId],
    queryFn: () => fetchApi<WalletData>(`/api/students/${studentId}/wallet`),
    retry: false,
  })
  const [mode, setMode] = useState<Mode>(null)
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('Cash')
  const [ref, setRef] = useState('')
  const [toId, setToId] = useState('')
  const refresh = () => { for (const k of ['wallet', 'student-fees', 'student-extra-fees', 'student', 'fees']) qc.invalidateQueries({ queryKey: [k] }) }
  const close = () => { setMode(null); setAmount(''); setRef(''); setToId('') }

  const send = useMutation({
    mutationFn: async () => {
      const n = Number(amount)
      if (mode === 'topup') return fetchApi<{ topUpId: string; topUpNumber: string; payments: unknown[]; bonus: number | null }>('/api/wallet/topups', { method: 'POST', body: JSON.stringify({ studentId, amount: n, method, transactionId: ref.trim() || null }) })
      if (mode === 'transfer') return fetchApi(`/api/students/${studentId}/wallet/transfer`, { method: 'POST', body: JSON.stringify({ toStudentId: toId, amount: n }) })
      return fetchApi('/api/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ studentId, amount: n, payoutMethod: method }) })
    },
    onSuccess: (r) => {
      const t = r as { topUpId?: string; topUpNumber?: string; payments?: unknown[]; bonus?: number | null }
      if (mode === 'topup') {
        const n = t.payments?.length ?? 0
        notify.success([L(`Topped up (${t.topUpNumber})`, `اتشحن (${t.topUpNumber})`), n && L(`invoices paid: ${n}`, `اتدفع ${arCount(n, AR_NOUN.invoice)}`), t.bonus && L(`bonus ${egp(t.bonus)} on the next invoice`, `هدية ${egp(t.bonus)} على الفاتورة الجاية`)].filter(Boolean).join(' · '))
        if (t.topUpId) window.open(`/topups/${t.topUpId}`, '_blank')
      } else notify.success(mode === 'transfer' ? L('Moved to the sibling', 'اتنقل لمحفظة الأخ') : L('Withdrawal requested — waiting for approval', 'طلب السحب اتبعت — مستني موافقة'))
      close(); refresh()
    },
    onError: (e: Error) => notify.error(e.message || L('Could not do it', 'ماتمّش')),
  })

  if (error || !data) return null
  const title = mode === 'topup' ? L('Top up the wallet', 'شحن المحفظة') : mode === 'transfer' ? L('Move to a sibling', 'تحويل لأخ / أخت') : L('Ask for a withdrawal', 'طلب سحب')
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center justify-between gap-2 text-sm">
          <span className="flex items-center gap-2"><Wallet className="h-4 w-4" /> {L('Wallet', 'المحفظة')}</span>
          <span className="font-mono text-base">{data.balance.toLocaleString('en-US')} {L('EGP', 'ج.م')}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {canTopUp && (
          <div className="flex flex-wrap gap-1.5">
            <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => setMode('topup')}><Plus className="h-3.5 w-3.5" /> {L('Top up', 'اشحن')}</Button>
            {(data.siblings?.length ?? 0) > 0 && data.balance > 0 && <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setMode('transfer')}><ArrowRightLeft className="h-3.5 w-3.5" /> {L('To a sibling', 'لأخ / أخت')}</Button>}
            {data.withdrawalAllowed && data.balance > 0 && <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setMode('withdraw')}><Undo2 className="h-3.5 w-3.5" /> {L('Withdraw', 'اسحب')}</Button>}
            <Link href={`/wallet-statement/${studentId}`} target="_blank"><Button size="sm" variant="ghost" className="h-7 gap-1 text-xs"><FileText className="h-3.5 w-3.5" /> {L('Statement', 'كشف الحساب')}</Button></Link>
          </div>
        )}
        {(data.pendingTopUps ?? 0) > 0 && <p className="text-xs text-amber-700">{data.pendingTopUps} {L('uploaded top-up(s) waiting for approval (Wallet page).', 'شحن مرفوع مستني موافقة (صفحة المحفظة).')}</p>}
        {(data.pendingWithdrawals ?? []).map((w) => <p key={w.id} className="text-xs text-amber-700">{L('Withdrawal of', 'سحب بمبلغ')} {w.amount} {L('EGP by', 'ج.م عن طريق')} {w.payoutMethod} {L('waiting for approval.', 'مستني موافقة.')}</p>)}
        <WalletLedger rows={data.transactions} />
      </CardContent>

      <Dialog open={!!mode} onOpenChange={(o) => { if (!o) close() }}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>
              {mode === 'topup' && L('The wallet then pays open invoices automatically, oldest first.', 'المحفظة بعدها بتدفع الفواتير المفتوحة لوحدها، الأقدم الأول.') + (data.minimumTopUp ? L(` Minimum ${egp(data.minimumTopUp)}.`, ` أقل مبلغ ${egp(data.minimumTopUp)}.`) : '')}
              {mode === 'transfer' && L(`Balance ${egp(data.balance)}.`, `الرصيد ${egp(data.balance)}.`)}
              {mode === 'withdraw' && L('Needs approval. The fee depends on how the money goes back.', 'محتاج موافقة. والرسوم حسب طريقة رجوع الفلوس.')}
              {mode === 'withdraw' && (data.bonusAtRisk ?? 0) > 0 && <b className="mt-1 block text-amber-800">{L(`Tell the family: the top-up bonus not used yet (${data.bonusAtRisk} EGP) ends when they withdraw.`, `قول للأسرة: مكافأة الشحن اللي لسه ما اتستخدمتش (${data.bonusAtRisk} ج.م) هتنتهي لما يسحبوا.`)}</b>}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1"><Label>{L('Amount (EGP)', 'المبلغ (ج.م)')}</Label><Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            {(mode === 'topup' || mode === 'withdraw') && (
              <div className="space-y-1"><Label>{mode === 'topup' ? L('Paid by', 'اتدفع عن طريق') : L('Money goes back by', 'الفلوس ترجع عن طريق')}</Label><PaymentMethodSelect value={method} onValueChange={setMethod} /></div>
            )}
            {mode === 'topup' && <div className="space-y-1"><Label>{L('Transaction no. (optional)', 'رقم العملية (اختياري)')}</Label><Input value={ref} onChange={(e) => setRef(e.target.value)} /></div>}
            {mode === 'transfer' && (
              <div className="space-y-1">
                <Label>{L('To', 'لـ')}</Label>
                <Select value={toId} onValueChange={setToId}>
                  <SelectTrigger><SelectValue placeholder={L('Choose the sibling', 'اختار الأخ / الأخت')} /></SelectTrigger>
                  <SelectContent>{(data.siblings ?? []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close}>{L('Cancel', 'إلغاء')}</Button>
              <Button disabled={!(Number(amount) > 0) || (mode === 'transfer' && !toId) || send.isPending} onClick={() => send.mutate()}>{L('Confirm', 'تأكيد')}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
