'use client'

/**
 * S967 + S969 (owner 14/12): paying the platform fee from the lock card itself.
 *  - one child and the wallet covers it → one button «pay from the wallet»;
 *  - two children or more → one box with every child, the total, and ONE button: the wallets that cover pay at once, the rest
 *    goes in ONE transfer with one receipt;
 *  - otherwise the normal «Pay now» of that invoice.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CreditCard, Users, Wallet } from 'lucide-react'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { PayAccounts, accountKey, rememberAccount, type PayAccount } from '@/components/portal/PayAccounts'

interface Kid { studentId: string; name: string; state: 'LOCKED' | 'SOON'; amount: number; wallet: number; checking: boolean; covered: boolean; transfer: number }
type Result = { paid: { name: string; amount: number }[]; sent: { name: string; amount: number }[] }
const sum = (l: number[]) => Math.round(l.reduce((a, b) => a + b, 0) * 100) / 100

/** studentId = the child of the screen (null = the family box alone, on the invoices page). */
export function FamilyFeePay({ studentId, payHref, tone = 'bg-rose-600 hover:bg-rose-700' }: { studentId: string | null; payHref?: string | null; tone?: string }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['family-lock'], queryFn: () => fetchApi<{ kids: Kid[] }>('/api/guardian-portal/lessons-lock'), retry: false, staleTime: 0 })
  const [open, setOpen] = useState(false)
  const [file, setFile] = useState<File | null>(null)
  const [account, setAccount] = useState<string | null>(null)
  const { data: wallet } = useQuery({ queryKey: ['parent-wallet'], queryFn: () => fetchApi<{ accounts: PayAccount[] }>('/api/guardian-portal/wallet'), enabled: open })

  const kids = (data?.kids ?? []).filter((k) => !k.checking)
  const one = kids.find((k) => k.studentId === studentId)
  const short = kids.filter((k) => !k.covered)
  const covered = kids.filter((k) => k.covered)
  const transfer = sum(short.map((k) => k.transfer))

  const pay = useMutation({
    mutationFn: async (ids: string[]): Promise<Result> => {
      if (!file) return fetchApi<Result>('/api/guardian-portal/lessons-lock', { method: 'POST', body: JSON.stringify({ studentIds: ids }) })
      const fd = new FormData()
      fd.append('studentIds', ids.join(',')); fd.append('file', file)
      const res = await fetchDirect('/api/guardian-portal/lessons-lock', { method: 'POST', body: fd }, 'RECEIPT')
      const j = await res.json().catch(() => ({}))
      if (!res.ok || j?.success === false) throw new Error(j?.error?.message || L('Could not send the receipt', 'الإيصال ماتبعتش'))
      rememberAccount(wallet?.accounts.find((a) => accountKey(a) === account))
      return j.data
    },
    onSuccess: (r) => {
      notify.success(r.sent.length
        ? L('Receipt sent — once the branch checks it, the lessons open', 'الإيصال اتبعت — أول ما الفرع يراجعه الدروس هتفتح')
        : L('Paid from the wallet — the lessons are open', 'اتدفعت من المحفظة — والدروس مفتوحة'))
      setOpen(false); setFile(null)
      qc.invalidateQueries() // the lock, the lessons, the homework, the quizzes, the wallet and the invoices all change together
    },
    onError: (e: Error) => notify.error(e.message),
  })

  const big = 'inline-flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl px-6 font-bold text-white disabled:opacity-60 sm:w-auto'

  if (kids.length < 2) {
    if (one?.covered) return (
      <button type="button" data-testid="fee-pay-wallet" disabled={pay.isPending} onClick={() => pay.mutate([one.studentId])} className={`${big} ${tone}`}>
        <Wallet className="h-5 w-5" aria-hidden />{pay.isPending ? L('Paying…', 'بيتدفع…') : L(`Pay ${egp(one.amount)} from the wallet`, `ادفع ${egp(one.amount)} من المحفظة`)}
      </button>
    )
    return payHref ? <Link href={payHref} className={`${big} ${tone}`}><CreditCard className="h-5 w-5" aria-hidden />{L('Pay now', 'ادفع دلوقتي')}</Link> : null
  }

  return (
    <div data-testid="family-fee" className="w-full space-y-2 rounded-xl border border-slate-200 bg-white p-3">
      <p className="flex items-center gap-1.5 text-sm font-bold text-slate-900"><Users className="h-4 w-4 text-slate-500" aria-hidden />{L(`Platform fees of your ${kids.length} children`, 'رسوم المنصة لأولادك')}</p>
      <ul className="divide-y divide-slate-100 text-sm">
        {kids.map((k) => (
          <li key={k.studentId} className="flex items-center justify-between gap-2 py-1.5">
            <span className="min-w-0"><b className="text-slate-800">{k.name}</b> <span className={`text-xs ${k.state === 'LOCKED' ? 'text-rose-700' : 'text-amber-700'}`}>{k.state === 'LOCKED' ? L('closed', 'مقفول') : L('closes soon', 'هيقفل قريب')}</span></span>
            <span className="shrink-0 text-end"><b className="text-slate-900">{egp(k.amount)}</b>{k.covered && <span className="block text-[11px] text-emerald-700">{L('the wallet covers it', 'المحفظة تكفيها')}</span>}</span>
          </li>
        ))}
      </ul>
      <button type="button" data-testid="family-fee-pay" disabled={pay.isPending} onClick={() => (short.length ? setOpen(true) : pay.mutate(kids.map((k) => k.studentId)))} className={`${big} sm:!w-full ${tone}`}>
        {short.length ? <CreditCard className="h-5 w-5" aria-hidden /> : <Wallet className="h-5 w-5" aria-hidden />}
        {pay.isPending && !open ? L('Paying…', 'بيتدفع…') : short.length ? L(`Pay all in one go · ${egp(sum(kids.map((k) => k.amount)))}`, `ادفعهم مرة واحدة · ${egp(sum(kids.map((k) => k.amount)))}`) : L(`Pay all from the wallets · ${egp(sum(kids.map((k) => k.amount)))}`, `ادفعهم من المحفظة · ${egp(sum(kids.map((k) => k.amount)))}`)}
      </button>
      {payHref && one && <Link href={payHref} className="block py-1 text-center text-xs text-slate-500 underline">{L(`Pay for ${one.name} only`, `ادفع لـ ${one.name} بس`)}</Link>}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>{L('One transfer for all of them', 'تحويل واحد ليهم كلهم')}</DialogTitle>
            <DialogDescription>{L('Send one amount and one receipt; we divide it between the children.', 'حوّل مبلغ واحد بإيصال واحد، وإحنا بنقسّمه على الأولاد.')}</DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-sm">
            <div className="rounded-xl bg-slate-50 p-3 text-center">
              <p className="text-xs text-slate-500">{L('Transfer', 'حوّل')}</p>
              <p className="text-2xl font-black text-slate-900" data-testid="family-fee-total">{egp(transfer)}</p>
              <p className="text-xs text-slate-500">{short.map((k) => `${k.name} ${egp(k.transfer)}`).join(' + ')}</p>
            </div>
            {covered.length > 0 && <p className="rounded-lg bg-emerald-50 px-3 py-2 text-xs text-emerald-800">{L(`Paid from the wallet at the same time: ${covered.map((k) => k.name).join(', ')}`, `وفي نفس الوقت هتتدفع من المحفظة: ${covered.map((k) => k.name).join(' و')}`)}</p>}
            {wallet ? <PayAccounts accounts={wallet.accounts} value={account} onChange={setAccount} /> : <div className="h-16 animate-pulse rounded-xl bg-slate-100" />}
            <div className="space-y-1"><Label htmlFor="family-fee-file">{L('Transfer receipt (photo or PDF)', 'صورة إيصال التحويل (صورة أو PDF)')}</Label><Input id="family-fee-file" type="file" accept="image/jpeg,image/png,application/pdf" onChange={(e) => setFile(e.target.files?.[0] ?? null)} /></div>
            <Button className="h-12 w-full text-base" disabled={!file || pay.isPending} onClick={() => pay.mutate(kids.map((k) => k.studentId))} data-testid="family-fee-send">{pay.isPending ? L('Sending…', 'بيتبعت…') : L('Send the receipt', 'ابعت الإيصال')}</Button>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/** The invoices page: the box shows only when two children or more have a platform fee due. */
export function FamilyFeeBox() {
  const { data } = useQuery({ queryKey: ['family-lock'], queryFn: () => fetchApi<{ kids: Kid[] }>('/api/guardian-portal/lessons-lock'), retry: false, staleTime: 0 })
  return (data?.kids ?? []).filter((k) => !k.checking).length > 1 ? <FamilyFeePay studentId={null} /> : null
}
