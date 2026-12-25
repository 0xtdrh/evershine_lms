'use client'
/**
 * S2421 + S817 (owner 24/12): printable pages of the partner portal — a receipt (money the partner paid us, numbered TN-PRC),
 * a «received» slip (money we paid, confirmed by its manager), and the statement itself. Both logos; always light.
 * Staff open the same receipt with ?staff=1 (partner_finance:read).
 */
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { methodLabel } from '@/lib/fees/method-label'
import { dayText, portalUrl } from './bits'

interface Slip { id: string; kind: 'RECEIPT' | 'PAYOUT'; number: string | null; amount: number; method: string; paidOn: string; reference: string | null; statement: string; left?: number; partner: string; received: { at: string; by: string | null; device: string | null } | null; logo: string | null }
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const param = (k: string) => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get(k))

function Head({ title, logo }: { title: string; logo: string | null }) {
  return (
    <div className="flex items-center justify-between gap-3 border-b border-slate-300 pb-3">
      <img src="/brand/bglogo.png" alt="TechNova" className="h-12 w-auto" />
      <h1 className="text-lg font-bold text-slate-900">{title}</h1>
      {logo ? <img src={logo} alt="" className="h-12 w-auto" /> : <span className="w-12" />}
    </div>
  )
}
function PrintBar() {
  return <div className="flex justify-end print:hidden"><button type="button" onClick={() => window.print()} className="inline-flex h-10 items-center gap-1 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white"><Printer className="h-4 w-4" />{L('Print / PDF', 'اطبع / PDF')}</button></div>
}

export function ReceiptPage({ id }: { id: string }) {
  const { locale } = useI18n()
  const staff = param('staff') === '1'
  const q = useQuery({ queryKey: ['pp-slip', id, staff], queryFn: () => fetchApi<Slip>(staff ? `/api/partner-payments/${id}/slip` : portalUrl(`/api/partner-portal/receipts/${id}`, param('as'))) })
  useEffect(() => { document.title = q.data?.number ?? 'TechNova' }, [q.data])
  if (q.isLoading) return <p className="p-6 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  if (q.error || !q.data) return <p className="p-6 text-center text-sm text-rose-600">{(q.error as Error)?.message ?? L('Not found', 'مش موجود')}</p>
  const d = q.data
  const rows: [string, string][] = [
    ...(d.number ? [[L('Receipt number', 'رقم الإيصال'), d.number] as [string, string]] : []),
    [d.kind === 'RECEIPT' ? L('Received from', 'استلمنا من') : L('Paid to', 'اتدفع لـ'), d.partner],
    [L('Amount', 'المبلغ'), egp(d.amount)],
    [L('How', 'الطريقة'), methodLabel(d.method, locale)],
    [L('Day', 'اليوم'), `${dayText(d.paidOn, locale)} ${d.paidOn.slice(0, 4)}`],
    ...(d.reference ? [[L('Reference', 'رقم العملية'), d.reference] as [string, string]] : []),
    [L('Statement', 'كشف الحساب'), d.statement],
    ...(d.left != null ? [[L('Left on the statement after it', 'الباقي على الكشف بعدها'), d.left > 0 ? egp(d.left) : L('Nothing — paid in full', 'مفيش — خالص')] as [string, string]] : []),
  ]
  return (
    <main className="keep-light mx-auto max-w-xl space-y-4 bg-white p-6 text-slate-900" data-document-page data-testid="pp-slip">
      <PrintBar />
      <Head title={d.kind === 'RECEIPT' ? L('Payment receipt', 'إيصال استلام') : L('Payment to a partner', 'دفعة لشريك')} logo={d.logo} />
      <dl className="divide-y divide-slate-200 text-sm">{rows.map(([k, v]) => <div key={k} className="flex justify-between gap-3 py-2"><dt className="text-slate-500">{k}</dt><dd className="font-semibold" dir="auto">{v}</dd></div>)}</dl>
      {d.kind === 'PAYOUT' && (d.received
        ? <p className="rounded-xl border border-emerald-300 bg-emerald-50 p-3 text-sm text-emerald-900">{L(`Received — confirmed by ${d.received.by ?? 'the manager'} on ${dayText(d.received.at.slice(0, 10), locale)} from the portal.`, `اتستلم — أكّده ${d.received.by ?? 'المدير'} يوم ${dayText(d.received.at.slice(0, 10), locale)} من البوابة.`)}</p>
        : <p className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">{L('Not confirmed by the partner yet.', 'الشريك لسه ماأكدش الاستلام.')}</p>)}
      {d.kind === 'RECEIPT' && <p className="text-xs text-slate-500">{L('Issued by the TechNova system. The number can be checked with TechNova.', 'صادر من سيستم TechNova. الرقم يتأكد منه مع TechNova.')}</p>}
    </main>
  )
}

interface Line { en: string; ar: string; quantity: number | null; rate: number | null; amount: number; youPay: boolean }
interface Side { who: 'YOU_PAY' | 'YOU_GET' | 'EVEN'; amount: number }
interface Statement { id: string; number: string; from: string | null; to: string | null; place: string | null; total: Side; rest: Side; lines: Line[]; previous: Side; payments: { id: string; youPaid: boolean; amount: number; method: string; paidOn: string | null; receipt?: string | null; receivedAt?: string | null }[] }

export function StatementPrintPage({ id }: { id: string }) {
  const { locale } = useI18n()
  const q = useQuery({ queryKey: ['pp-statement-print', id], queryFn: () => fetchApi<Statement>(portalUrl(`/api/partner-portal/money/${id}`, param('as'))) })
  useEffect(() => { document.title = q.data?.number ?? 'TechNova' }, [q.data])
  if (q.isLoading) return <p className="p-6 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  if (q.error || !q.data) return <p className="p-6 text-center text-sm text-rose-600">{(q.error as Error)?.message ?? L('Not found', 'مش موجود')}</p>
  const s = q.data
  const side = (x: Side) => (x.who === 'EVEN' ? L('Even', 'متساوي') : `${x.who === 'YOU_PAY' ? L('You pay', 'عليك') : L('You receive', 'ليك')} ${egp(x.amount)}`)
  return (
    <main className="keep-light mx-auto max-w-2xl space-y-4 bg-white p-6 text-slate-900" data-document-page data-testid="pp-statement-print">
      <PrintBar />
      <Head title={L('Statement of account', 'كشف حساب')} logo={null} />
      <p className="text-sm">{s.number}{s.place ? ` · ${s.place}` : ''}{s.from && s.to ? ` · ${dayText(s.from, locale)} ← ${dayText(s.to, locale)}` : ''}</p>
      <table className="w-full text-sm">
        <tbody className="divide-y divide-slate-200">
          {s.lines.map((l, i) => <tr key={i}><td className="py-1.5">{L(l.en, l.ar)}{l.quantity != null && l.rate != null ? <span className="text-xs text-slate-500"> ({l.quantity} × {l.rate})</span> : null}</td><td className="py-1.5 text-end tabular-nums">{l.youPay ? L('You pay', 'عليك') : L('You receive', 'ليك')} {egp(l.amount)}</td></tr>)}
          {s.previous.who !== 'EVEN' && <tr><td className="py-1.5">{L('Rest of earlier statements', 'باقي كشوف قبل كده')}</td><td className="py-1.5 text-end tabular-nums">{side(s.previous)}</td></tr>}
          <tr className="font-bold"><td className="py-2">{L('Total', 'الإجمالي')}</td><td className="py-2 text-end tabular-nums">{side(s.total)}</td></tr>
        </tbody>
      </table>
      {!!s.payments.length && (
        <section>
          <h2 className="mb-1 text-sm font-bold">{L('Payments', 'الدفعات')}</h2>
          <ul className="divide-y divide-slate-200 text-sm">{s.payments.map((p) => <li key={p.id} className="flex justify-between gap-2 py-1.5"><span>{p.youPaid ? L('You paid', 'دفعت') : L('We paid you', 'دفعنالكم')} · {methodLabel(p.method, locale)}{p.paidOn ? ` · ${dayText(p.paidOn, locale)}` : ''}{p.receipt ? ` · ${p.receipt}` : ''}{!p.youPaid ? ` · ${p.receivedAt ? L('received', 'اتستلم') : L('not confirmed yet', 'لسه ماتأكدش')}` : ''}</span><span className="tabular-nums">{egp(p.amount)}</span></li>)}</ul>
        </section>
      )}
      <p className="text-sm font-bold">{L('Still open', 'الباقي')}: {side(s.rest)}</p>
    </main>
  )
}
