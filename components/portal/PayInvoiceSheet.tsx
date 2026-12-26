'use client'

/**
 * S663 + S661 (owner 9/12, parent piece 4): ONE way to pay an invoice — through the child's wallet.
 *  - The wallet already holds enough (e.g. refund money) → «pay from the wallet» in one tap.
 *  - Otherwise the sheet says exactly what is missing («the wallet has 200, 650 left») and the top-up amount is filled in;
 *    the receipt is a wallet top-up TIED to this invoice, so once the branch checks it the wallet pays THIS invoice first.
 *  - S599: accounts with one-tap copy, the last used first (PayAccounts).
 * The old «upload a receipt on the invoice» stays only for students and for receipts already waiting.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { fmtDate, useNextPart } from '@/components/fees/InstallmentsPanel'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PayAccounts, rememberAccount, accountKey, type PayAccount } from './PayAccounts'
import { payPlan } from '@/lib/portal/pay-plan'
import { trackTap } from '@/lib/perf/client'

export interface PayInvoice { id: string; challanNumber?: string | null; totalAmount: number | string; paidAmount: number | string; studentId: string }
interface WalletData {
  wallets: { studentId: string; name: string; balance: number; minimumTopUp: number; pendingTopUps: { id: string; amount: number }[] }[]
  online: { enabled: boolean; feePercent: number; feeFixed: number }
  accounts: PayAccount[]
}

const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const r2 = (n: number) => Math.round(n * 100) / 100


export function PayInvoiceSheet({ invoice, open, onOpenChange }: { invoice: PayInvoice | null; open: boolean; onOpenChange: (o: boolean) => void }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['parent-wallet'], queryFn: () => fetchApi<WalletData>('/api/guardian-portal/wallet'), enabled: open })
  const [amount, setAmount] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [remarks, setRemarks] = useState('')
  const [account, setAccount] = useState<string | null>(null)

  const wallet = data?.wallets.find((w) => w.studentId === invoice?.studentId)
  const remaining = invoice ? r2(Number(invoice.totalAmount) - Number(invoice.paidAmount)) : 0
  const plan = wallet ? payPlan(remaining, wallet.balance, wallet.minimumTopUp) : null
  // S2557: the part asked now, when the invoice is paid in instalments (what the wallet already has counts first)
  const next = useNextPart(invoice?.id, open)
  const partNeed = next && plan && next.left + 0.009 < remaining ? r2(next.left - Math.max(0, wallet!.balance)) : 0
  const shownAmount = amount || (plan?.kind === 'TOPUP' ? String(plan.topUp) : '')

  const done = (msg: string) => {
    notify.success(msg)
    for (const k of [['fees'], ['fee-invoice', invoice?.id], ['parent-wallet'], ['parent-home'], ['family-invoice']]) qc.invalidateQueries({ queryKey: k })
    setAmount(''); setFile(null); setRemarks(''); onOpenChange(false)
  }

  const payWallet = useMutation({
    mutationFn: () => fetchApi(`/api/guardian-portal/invoices/${invoice!.id}/pay-from-wallet`, { method: 'POST', body: '{}' }),
    onSuccess: () => { trackTap('fees:pay-wallet'); done(L('Paid from the wallet — the receipt is in the bell', 'اتدفعت من المحفظة — الإيصال وصلك في الإشعارات')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const sendReceipt = useMutation({
    mutationFn: async () => {
      const fd = new FormData()
      fd.append('studentId', invoice!.studentId); fd.append('amount', shownAmount); fd.append('invoiceId', invoice!.id); fd.append('file', file!)
      if (remarks) fd.append('remarks', remarks)
      const res = await fetchDirect('/api/guardian-portal/wallet/topups', { method: 'POST', body: fd }, 'RECEIPT')
      const j = await res.json().catch(() => ({}))
      if (!res.ok || j?.success === false) throw new Error(j?.error?.message || L('Could not send the receipt', 'الإيصال ماتبعتش'))
      rememberAccount(data?.accounts.find((a) => accountKey(a) === account))
    },
    onSuccess: () => { trackTap('fees:pay-proof'); done(L('Receipt sent — once the branch checks it, this invoice is paid', 'الإيصال اتبعت — أول ما الفرع يراجعه الفاتورة دي هتتدفع')) },
    onError: (e: Error) => notify.error(e.message),
  })

  const n = Number(shownAmount)
  // S2557: the blue note named the whole invoice even after the parent chose «this instalment only»
  const part = !!plan && partNeed > 0 && n === partNeed && n < plan.missing
  const canSend = !!file && n > 0 && (!plan || n + 0.001 >= (wallet?.minimumTopUp ?? 0))

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{L('Pay the invoice', 'ادفع الفاتورة')}{invoice?.challanNumber ? <span className="block text-xs font-normal text-slate-500"><bdi dir="ltr">{invoice.challanNumber}</bdi></span> : null}</DialogTitle>
          <DialogDescription>{L('Every payment goes into the wallet first; the wallet pays the invoice.', 'كل دفعة بتدخل المحفظة الأول، والمحفظة بتدفع الفاتورة.')}</DialogDescription>
        </DialogHeader>
        {!plan || !data ? <div className="h-32 animate-pulse rounded-xl bg-slate-100" /> : (
          <div className="space-y-3 text-sm">
            {/* the three numbers that matter, in plain words */}
            <div className="grid grid-cols-3 gap-2 text-center" data-testid="pay-numbers">
              <div className="rounded-xl bg-slate-50 p-2"><p className="text-[11px] text-slate-500">{L('Invoice', 'الفاتورة')}</p><p className="font-bold text-slate-900">{money(remaining)}</p></div>
              <div className="rounded-xl bg-slate-50 p-2"><p className="text-[11px] text-slate-500">{L('In the wallet', 'في المحفظة')}</p><p className="font-bold text-slate-900">{money(Math.max(0, wallet!.balance))}</p></div>
              <div className={`rounded-xl p-2 ${plan.missing > 0 ? 'bg-amber-50' : 'bg-emerald-50'}`}><p className="text-[11px] text-slate-500">{L('Left to pay', 'الباقي')}</p><p className={`font-bold ${plan.missing > 0 ? 'text-amber-800' : 'text-emerald-700'}`}>{money(plan.missing)}</p></div>
            </div>

            {plan.kind === 'WALLET' ? (
              <Button className="h-12 w-full text-base" disabled={payWallet.isPending} onClick={() => payWallet.mutate()} data-testid="pay-from-wallet">
                {L(`Pay ${money(plan.fromWallet)} from the wallet`, `ادفع ${money(plan.fromWallet)} من المحفظة`)}
              </Button>
            ) : (
              <>
                {/* 9/12 owner: «where is pay from the wallet?» — say why, and point at a sibling's wallet that has money */}
                <p className="rounded-lg bg-sky-50 px-3 py-2 text-xs leading-relaxed text-sky-900" data-testid="pay-why-topup">
                  {wallet!.balance > 0
                    ? part ? L(`Send ${money(n)}; once the branch checks the receipt, this instalment is paid from the wallet by itself.`, `حوّل ${money(n)}، وأول ما الفرع يراجع الإيصال القسط ده بيتدفع من المحفظة لوحده.`)
                    : L(`The wallet has ${money(wallet!.balance)} — send the ${money(plan.missing)} left; once the branch checks the receipt, the invoice is paid from the wallet by itself.`, `المحفظة فيها ${money(wallet!.balance)} بس — حوّل الباقي ${money(plan.missing)}، وأول ما الفرع يراجع الإيصال الفاتورة بتتدفع من المحفظة لوحدها.`)
                    : part ? L(`${wallet!.name}'s wallet is empty — send ${money(n)}; once the branch checks the receipt, this instalment is paid from the wallet by itself.`, `محفظة ${wallet!.name} فاضية — حوّل ${money(n)}، وأول ما الفرع يراجع الإيصال القسط ده بيتدفع من المحفظة لوحده.`)
                    : L(`${wallet!.name}'s wallet is empty — send ${money(plan.missing)}; once the branch checks the receipt, the invoice is paid from the wallet by itself.`, `محفظة ${wallet!.name} فاضية — حوّل ${money(plan.missing)}، وأول ما الفرع يراجع الإيصال الفاتورة بتتدفع من المحفظة لوحدها.`)}
                </p>
                {(() => {
                  const sib = data.wallets.filter((w) => w.studentId !== wallet!.studentId && w.balance >= plan.missing).sort((x, y) => y.balance - x.balance)[0]
                  return sib ? (
                    <a href="/dashboard/fees#wallets" data-testid="pay-sibling" className="block rounded-lg border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                      {L(`${sib.name}'s wallet has ${money(sib.balance)} — move ${money(plan.missing)} to ${wallet!.name} (Wallets → «To another child»), then pay in one tap ›`, `محفظة ${sib.name} فيها ${money(sib.balance)} — انقل ${money(plan.missing)} لـ ${wallet!.name} (المحافظ ← «لابن تاني») وبعدين ادفع بضغطة ›`)}
                    </a>
                  ) : null
                })()}
                {wallet!.pendingTopUps.length > 0 && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{L('A receipt is already waiting to be checked.', 'فيه إيصال لسه بيتراجع.')} {L('Send another only for a new transfer.', 'ابعت تاني بس لو حوّلت تحويل جديد.')}</p>}
                <PayAccounts accounts={data.accounts} value={account} onChange={setAccount} />
                <div className="space-y-1">
                  <Label>{L('Amount you transferred (EGP)', 'المبلغ اللي حوّلته (ج)')}</Label>
                  {partNeed > 0 && partNeed < plan.missing && partNeed + 0.001 >= wallet!.minimumTopUp && (
                    <div className="grid grid-cols-2 gap-2" data-testid="pay-part">
                      {([[partNeed, L('This instalment', 'القسط ده بس'), L(`by ${fmtDate(next!.dueDate)}`, `لحد ${fmtDate(next!.dueDate)}`)], [plan.missing, L('All that is left', 'الباقي كله'), '']] as const).map(([v, t, d]) => (
                        <button key={t} type="button" aria-pressed={Number(shownAmount) === v} onClick={() => setAmount(String(v))} className={`min-h-12 rounded-xl border-2 p-2 text-center ${Number(shownAmount) === v ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200'}`}>
                          <span className="block text-xs text-slate-600">{t}{d && ` · ${d}`}</span><b className="text-slate-900">{money(v)}</b>
                        </button>
                      ))}
                    </div>
                  )}
                  <Input type="number" inputMode="decimal" min={1} value={shownAmount} onChange={(e) => setAmount(e.target.value)} data-testid="pay-amount" />
                  {plan.topUp > plan.missing && <p className="text-xs text-slate-500">{L('Minimum top-up', 'أقل شحن')} {money(plan.topUp)} — {L('the rest stays in the wallet.', 'الباقي يفضل في المحفظة.')}</p>}
                  {n > plan.missing && plan.topUp <= plan.missing && <p className="text-xs text-slate-500">{L('The extra stays in the wallet for next month.', 'الزيادة تفضل في المحفظة للشهر الجاي.')}</p>}
                </div>
                <div className="space-y-1"><Label>{L('Transfer receipt (photo or PDF)', 'صورة إيصال التحويل (صورة أو PDF)')}</Label><Input type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
                <div className="space-y-1"><Label>{L('Note (optional)', 'ملاحظة (اختياري)')}</Label><Input value={remarks} onChange={(e) => setRemarks(e.target.value)} maxLength={500} placeholder={L('e.g. InstaPay reference', 'مثلاً: رقم عملية إنستاباي')} /></div>
                <Button className="h-12 w-full text-base" disabled={!canSend || sendReceipt.isPending} onClick={() => sendReceipt.mutate()} data-testid="pay-send">
                  {sendReceipt.isPending ? L('Sending…', 'بيتبعت…') : L('Send the receipt', 'ابعت الإيصال')}
                </Button>
                {data.online.enabled && <Link href="/dashboard/fees#wallets" onClick={() => onOpenChange(false)} className="block text-center text-xs text-slate-500 underline">{L('Pay online by card instead', 'أو ادفع أونلاين بالكارت')}</Link>}
              </>
            )}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
