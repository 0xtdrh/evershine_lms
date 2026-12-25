'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { walletNote } from '@/components/wallet/WalletLedger'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { WalletLedger, type LedgerRow } from '@/components/wallet/WalletLedger'
import { PayAccounts, accountKey, rememberAccount } from './PayAccounts'
import { Wallet, Plus, ArrowRightLeft, Undo2, FileText } from 'lucide-react'
import { L } from '@/lib/i18n/client'

interface ChildWallet { studentId: string; name: string; balance: number; reward?: number; bonusAtRisk?: number; visibleToStudent: boolean; invoicesVisibleToStudent: boolean; minimumTopUp: number; withdrawalAllowed: boolean; pendingTopUps: { id: string; amount: number; createdAt: string }[]; transactions: LedgerRow[] }
interface Data { wallets: ChildWallet[]; online: { enabled: boolean; feePercent: number; feeFixed: number }; accounts: { label: string; accountNumber?: string | null; accountName?: string | null; kind?: string }[]; payoutMethods: string[]; withdrawFees?: Record<string, { type: 'FIXED' | 'PERCENT'; value: number } | null> }
type Mode = { kind: 'topup' | 'transfer' | 'withdraw'; child: ChildWallet } | null

const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`

/** Parent portal wallets (phase B): each child's balance, top up (receipt or online), move between children, withdraw, show/hide for the child. */
export function ParentWalletCard() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['parent-wallet'], queryFn: () => fetchApi<Data>('/api/guardian-portal/wallet') })
  const [mode, setMode] = useState<Mode>(null)
  const [amount, setAmount] = useState('')
  const [way, setWay] = useState<'PROOF' | 'ONLINE'>('PROOF')
  const [file, setFile] = useState<File | null>(null)
  const [remarks, setRemarks] = useState('')
  const [account, setAccount] = useState<string | null>(null)
  const [toId, setToId] = useState('')
  const [payout, setPayout] = useState('')
  const refresh = () => qc.invalidateQueries({ queryKey: ['parent-wallet'] })
  const close = () => { setMode(null); setAmount(''); setFile(null); setRemarks(''); setToId(''); setPayout('') }
  const wf = mode?.kind === 'withdraw' && data?.withdrawFees && payout ? data.withdrawFees[payout] : null
  const withdrawFee = wf && Number(amount) > 0 ? Math.round(Math.min(Number(amount), wf.type === 'PERCENT' ? (Number(amount) * wf.value) / 100 : wf.value) * 100) / 100 : 0
  const fee = data && way === 'ONLINE' && Number(amount) > 0 ? Math.round(((Number(amount) * data.online.feePercent) / 100 + data.online.feeFixed) * 100) / 100 : 0

  const visibility = useMutation({
    mutationFn: ({ studentId, visible, what = 'WALLET' }: { studentId: string; visible: boolean; what?: 'WALLET' | 'INVOICES' }) => fetchApi('/api/guardian-portal/wallet/visibility', { method: 'PATCH', body: JSON.stringify({ studentId, visible, what }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); refresh() },
  })
  const send = useMutation({
    mutationFn: async () => {
      const c = mode!.child
      const n = Number(amount)
      if (mode!.kind === 'topup' && way === 'ONLINE') {
        return fetchApi<{ checkoutUrl: string }>('/api/guardian-portal/wallet/topups', { method: 'POST', body: JSON.stringify({ studentId: c.studentId, amount: n, mode: 'ONLINE' }) })
      }
      if (mode!.kind === 'topup') {
        const fd = new FormData()
        fd.append('studentId', c.studentId); fd.append('amount', String(n)); fd.append('file', file!); if (remarks) fd.append('remarks', remarks)
        const res = await fetchDirect('/api/guardian-portal/wallet/topups', { method: 'POST', body: fd }, 'RECEIPT')
        if (res.ok) rememberAccount(data?.accounts.find((a) => accountKey(a) === account))
        const body = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(body?.error?.message || L('Could not send the receipt', 'الإيصال ماتبعتش'))
        return body.data
      }
      if (mode!.kind === 'transfer') return fetchApi('/api/guardian-portal/wallet/transfer', { method: 'POST', body: JSON.stringify({ fromId: c.studentId, toId, amount: n }) })
      return fetchApi('/api/guardian-portal/wallet/withdrawals', { method: 'POST', body: JSON.stringify({ studentId: c.studentId, amount: n, payoutMethod: payout }) })
    },
    onSuccess: (r) => {
      const online = r as { checkoutUrl?: string }
      if (online?.checkoutUrl) { window.location.href = online.checkoutUrl; return }
      notify.success(mode?.kind === 'topup' ? L('Receipt sent — the wallet is topped up once it is checked', 'الإيصال اتبعت — المحفظة هتتشحن بعد ما يتراجع') : mode?.kind === 'transfer' ? L('Moved', 'اتنقل') : L('Request sent — you will be notified', 'الطلب اتبعت — هيوصلك إشعار'))
      close(); refresh()
    },
    onError: (e: Error) => notify.error(e.message || L('Could not do it', 'ماينفعش دلوقتي')),
  })

  if (!data?.wallets.length) return null
  const others = (c: ChildWallet) => data.wallets.filter((w) => w.studentId !== c.studentId)
  const valid = mode && Number(amount) > 0 && (
    mode.kind === 'topup' ? (way === 'ONLINE' || !!file) && Number(amount) + 0.001 >= mode.child.minimumTopUp
      : mode.kind === 'transfer' ? !!toId && Number(amount) <= mode.child.balance
        : !!payout && Number(amount) <= mode.child.balance - (mode.child.reward ?? 0)
  )
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-sm"><Wallet className="h-4 w-4 text-indigo-600" /> {L('Wallets', 'المحافظ')}</CardTitle>
        <CardDescription>{L('Top up the wallet; it pays the invoices automatically, oldest first.', 'اشحن المحفظة، وهي بتدفع الفواتير لوحدها من الأقدم للأحدث.')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        {data.wallets.map((c) => (
          <div key={c.studentId} className="space-y-2 rounded-lg border border-slate-200 p-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-medium text-slate-800">{c.name}</span>
              <span className="font-mono text-base font-bold text-indigo-700">{money(c.balance)}</span>
            </div>
            {(c.reward ?? 0) > 0 && <p className="text-xs text-amber-700">🎁 {L('Of it', 'منها')} {money(c.reward!)} {L('referral reward — for courses only (not withdrawn as cash)', 'مكافأة إحالة — للكورسات بس (مابتتسحبش كاش)')}</p>}
            <div className="flex flex-wrap gap-1.5">
              <Button size="sm" className="h-7 gap-1 text-xs" onClick={() => { setWay(data.online.enabled ? 'ONLINE' : 'PROOF'); setMode({ kind: 'topup', child: c }) }}><Plus className="h-3.5 w-3.5" /> {L('Top up', 'اشحن')}</Button>
              {others(c).length > 0 && c.balance > 0 && <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setMode({ kind: 'transfer', child: c })}><ArrowRightLeft className="h-3.5 w-3.5" /> {L('To another child', 'لابن تاني')}</Button>}
              {c.withdrawalAllowed && c.balance - (c.reward ?? 0) > 0 && <Button size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => setMode({ kind: 'withdraw', child: c })}><Undo2 className="h-3.5 w-3.5" /> {L('Withdraw', 'اسحب')}</Button>}
              <Link href={`/wallet-statement/${c.studentId}`} target="_blank"><Button size="sm" variant="ghost" className="h-7 gap-1 text-xs"><FileText className="h-3.5 w-3.5" /> {L('Statement', 'كشف الحساب')}</Button></Link>
            </div>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={c.visibleToStudent} onChange={(e) => visibility.mutate({ studentId: c.studentId, visible: e.target.checked })} />
              {L(`${c.name.split(' ')[0]} can see this wallet in their own portal`, `المحفظة دي ظاهرة لـ ${c.name.split(' ')[0]} في البوابة`)}
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-600">
              <input type="checkbox" checked={c.invoicesVisibleToStudent} onChange={(e) => visibility.mutate({ studentId: c.studentId, visible: e.target.checked, what: 'INVOICES' })} />
              {L(`${c.name.split(' ')[0]} can see the invoices in their own portal`, `الفواتير ظاهرة لـ ${c.name.split(' ')[0]} في البوابة`)}
            </label>
            {c.pendingTopUps.map((t) => <p key={t.id} className="text-xs text-amber-700">{L('Top-up of', 'شحن بمبلغ')} {money(t.amount)} {L('waiting to be checked.', 'مستني المراجعة.')}</p>)}
            <WalletLedger rows={c.transactions} max={6} />
          </div>
        ))}
      </CardContent>

      <Dialog open={!!mode} onOpenChange={(o) => { if (!o) close() }}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{mode?.kind === 'topup' ? `${L('Top up', 'اشحن لـ')} ${mode.child.name}` : mode?.kind === 'transfer' ? L('Move to another child', 'انقل لابن تاني') : L('Ask for money back', 'اطلب استرجاع فلوس')}</DialogTitle>
            <DialogDescription>
              {mode?.kind === 'topup' && (mode.child.minimumTopUp ? `${L('Minimum', 'أقل مبلغ')} ${money(mode.child.minimumTopUp)}.` : L('Any amount.', 'أي مبلغ.'))}
              {mode?.kind === 'transfer' && `${L('Balance', 'الرصيد')} ${money(mode.child.balance)}.`}
              {mode?.kind === 'withdraw' && L('Needs approval. A fee may apply depending on how the money goes back.', 'محتاج موافقة. ممكن يكون فيه رسوم حسب طريقة رجوع الفلوس.')}
              {mode?.kind === 'withdraw' && (mode.child.bonusAtRisk ?? 0) > 0 && <b className="mt-1 block text-amber-800">{L(`The top-up bonus not used yet (${money(mode.child.bonusAtRisk!)}) ends if you withdraw.`, `مكافأة الشحن اللي لسه ما استخدمتوهاش (${money(mode.child.bonusAtRisk!)}) هتنتهي لو سحبتوا.`)}</b>}
              {mode?.kind === 'withdraw' && (mode.child.reward ?? 0) > 0 && ` ${L('Most you can ask:', 'أقصى مبلغ:')} ${money(mode.child.balance - (mode.child.reward ?? 0))} (${L('the referral reward is for courses only', 'مكافأة الإحالة للكورسات بس')}).`}
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="space-y-1"><Label>{L('Amount (EGP)', 'المبلغ (ج.م)')}</Label><Input type="number" min={1} value={amount} onChange={(e) => setAmount(e.target.value)} /></div>
            {mode?.kind === 'topup' && (
              <>
                <div className="flex gap-2">
                  {data.online.enabled && <button type="button" onClick={() => setWay('ONLINE')} className={`flex-1 rounded-lg border px-3 py-2 text-xs ${way === 'ONLINE' ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200'}`}>{L('Card / wallet (online)', 'كارت / محفظة (أونلاين)')}</button>}
                  <button type="button" onClick={() => setWay('PROOF')} className={`flex-1 rounded-lg border px-3 py-2 text-xs ${way === 'PROOF' ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200'}`}>{L('Transfer + upload the receipt', 'تحويل + ارفع الإيصال')}</button>
                </div>
                {way === 'ONLINE' && Number(amount) > 0 && <p className="rounded bg-slate-50 px-2 py-1 text-xs">{L('You pay', 'هتدفع')} {money(Number(amount) + fee)} ({money(Number(amount))} {L('+ online fee', '+ مصاريف الأونلاين')} {money(fee)})؛ {L('the wallet gets', 'المحفظة هتاخد')} {money(Number(amount))}.</p>}
                {way === 'PROOF' && (
                  <>
                    {/* S599: one-tap copy, the account used last first */}
                    <PayAccounts accounts={data.accounts} value={account} onChange={setAccount} />
                    <div className="space-y-1"><Label>{L('Transfer receipt (photo or PDF)', 'إيصال التحويل (صورة أو PDF)')}</Label><Input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
                    <div className="space-y-1"><Label>{L('Note (optional)', 'ملاحظة (اختياري)')}</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} /></div>
                  </>
                )}
              </>
            )}
            {mode?.kind === 'transfer' && (
              <div className="space-y-1">
                <Label>{L('To', 'لـ')}</Label>
                <Select value={toId} onValueChange={setToId}>
                  <SelectTrigger><SelectValue placeholder={L('Choose', 'اختار')} /></SelectTrigger>
                  <SelectContent>{others(mode.child).map((w) => <SelectItem key={w.studentId} value={w.studentId}>{w.name}</SelectItem>)}</SelectContent>
                </Select>
              </div>
            )}
            {mode?.kind === 'withdraw' && (
              <div className="space-y-1">
                <Label>{L('Money goes back by', 'الفلوس بترجع عن طريق')}</Label>
                <Select value={payout} onValueChange={setPayout}>
                  <SelectTrigger><SelectValue placeholder={L('Choose', 'اختار')} /></SelectTrigger>
                  <SelectContent>{data.payoutMethods.map((m) => <SelectItem key={m} value={m}>{walletNote(m)}</SelectItem>)}</SelectContent>
                </Select>
                {payout && Number(amount) > 0 && (
                  <p className="rounded bg-slate-50 px-2 py-1 text-xs">
                    {withdrawFee > 0
                      ? <>{L('Fee', 'الرسوم')} {money(withdrawFee)} — {L('you get', 'هيوصلك')} {money(Number(amount) - withdrawFee)}</>
                      : L('No fee for this way.', 'مفيش رسوم على الطريقة دي.')}
                  </p>
                )}
              </div>
            )}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close}>{L('Cancel', 'إلغاء')}</Button>
              <Button disabled={!valid || send.isPending} onClick={() => send.mutate()}>{mode?.kind === 'topup' && way === 'ONLINE' ? L('Pay online', 'ادفع أونلاين') : L('Send', 'ابعت')}</Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </Card>
  )
}
