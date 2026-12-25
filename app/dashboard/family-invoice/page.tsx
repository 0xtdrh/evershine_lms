'use client'

/**
 * Batch B (owner 5/12): «Family invoice» — find a family by mobile (or open from a student: ?studentId=), see every open
 * invoice of the children on one sheet, take ONE payment that is split oldest first, print the family receipt.
 */
import { useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Search } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { ask } from '@/components/ui/confirm-dialog'
import { methodLabel } from '@/lib/fees/method-label'
import { FamilySheet, type Sheet } from '@/components/fees/FamilySheet'

export default function FamilyInvoicePage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const sp = useSearchParams()
  const [phone, setPhone] = useState(sp.get('phone') ?? '')
  const [q, setQ] = useState(sp.get('studentId') ? `studentId=${sp.get('studentId')}` : sp.get('phone') ? `phone=${encodeURIComponent(sp.get('phone')!)}` : '')
  const [amount, setAmount] = useState('')
  const [method, setMethod] = useState('')
  const [done, setDone] = useState<{ ref: string; paid: number; notPaid: number } | null>(null)
  const { data, error, isFetching, refetch } = useQuery({ queryKey: ['family-invoice', q], queryFn: () => fetchApi<Sheet>(`/api/family-invoice?${q}`), enabled: !!q && ready && can('fees', 'read'), retry: false })
  type Late = { invoiceId: string; number: string; studentId: string; student: string; group: string | null; phone: string | null; lateAmount: number; since: string }
  const { data: late } = useQuery({ queryKey: ['late-installments'], queryFn: () => fetchApi<Late[]>('/api/family-invoice?late=1'), enabled: ready && can('fees', 'read') && !q })
  const { data: methods } = useQuery({ queryKey: ['payment-methods'], queryFn: () => fetchApi<{ name: string }[]>('/api/payment-methods'), enabled: ready && can('fees', 'update') })
  const pay = useMutation({
    mutationFn: (b: object) => fetchApi<{ ref: string; paid: number; notPaid: number }>('/api/family-invoice/pay', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r) => { setDone(r); setAmount(''); refetch(); notify.success(L(`Paid ${r.paid} EGP`, `اتدفع ${r.paid} ج.م`)) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('fees', 'read')) return <AccessDenied title={L('Family invoice', 'فاتورة العيلة')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const submit = async () => {
    const n = Number(amount)
    if (!data || !(n > 0) || !method) return notify.error(L('Write the amount and pick the method', 'اكتب المبلغ واختار طريقة الدفع'))
    if (await ask(L(`Take ${n} EGP from ${data.family.name || data.family.phone}? It is split over the invoices, oldest first.`, `استلام ${n} ج.م من ${data.family.name || data.family.phone}؟ المبلغ بيتوزع على الفواتير، الأقدم الأول.`), { yes: L('Take the payment', 'استلم') })) pay.mutate({ guardianId: data.family.id, amount: n, method })
  }
  return (
    <div className="mx-auto max-w-2xl space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('Family invoice', 'فاتورة العيلة')}</h1>
        <p className="text-sm text-slate-500">{L('Every open invoice of the children on one sheet, one payment, one receipt.', 'كل فواتير الأولاد المفتوحة في ورقة واحدة، ودفعة واحدة، وإيصال واحد.')}</p>
      </div>
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); setDone(null); setQ(`phone=${encodeURIComponent(phone.trim())}`) }}>
        <input className="h-11 flex-1 rounded-xl border border-slate-200 px-3" dir="ltr" inputMode="tel" placeholder={L('Family mobile', 'موبايل العيلة')} value={phone} onChange={(e) => setPhone(e.target.value)} />
        <button type="submit" className="inline-flex h-11 items-center gap-1 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white"><Search className="h-4 w-4" /> {L('Find', 'دوّر')}</button>
      </form>
      {error && <p className="text-sm text-rose-600">{(error as Error).message}</p>}
      {isFetching && !data && <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {!q && late && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="late-installments">
          <p className="text-sm font-semibold text-slate-900">{L('Instalment parts past their date', 'أقساط عدّى معادها')} <span className="text-slate-500">({late.length})</span></p>
          <p className="text-xs text-slate-500">{L('Reminder only — lessons are never locked. Tap a row to open the family.', 'تذكير بس — الدروس مابتتقفلش. دوس على السطر يفتح العيلة.')}</p>
          {!late.length ? <p className="py-3 text-center text-sm text-slate-500">{L('Nothing late.', 'مفيش حاجة متأخرة.')}</p> : late.map((r) => (
            <button key={r.invoiceId} type="button" onClick={() => { setDone(null); setQ(`studentId=${r.studentId}`) }} className="flex w-full items-center gap-2 rounded-xl border border-slate-100 p-2 text-start text-sm hover:bg-slate-50">
              <span className="flex-1"><b>{r.student}</b> <span className="text-xs text-slate-500">{[r.group, r.number].filter(Boolean).join(' · ')}</span></span>
              <span className="font-bold text-rose-700">{r.lateAmount.toLocaleString('en-US')} {L('EGP', 'ج.م')}</span>
            </button>
          ))}
        </section>
      )}
      {data && (
        <>
          <div className="rounded-2xl bg-slate-50 p-3 text-sm"><b>{data.family.name || '—'}</b> · <span dir="ltr">{data.family.phone}</span><p className="text-xs text-slate-500">{data.family.children.map((c) => c.name).join('، ')}</p></div>
          {done && (
            <div className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900" data-testid="family-paid">
              {L(`Paid ${done.paid} EGP.`, `اتدفع ${done.paid} ج.م.`)}{done.notPaid > 0 ? L(` ${done.notPaid} EGP were not used (an invoice that cannot be paid in part).`, ` ${done.notPaid} ج.م ماتستخدمتش (فاتورة مينفعش تتدفع جزء منها).`) : ''}{' '}
              <a href={`/receipts/family/${done.ref}`} target="_blank" rel="noreferrer" className="font-semibold underline">{L('Family receipt', 'إيصال العيلة')}</a>
            </div>
          )}
          <FamilySheet sheet={data} />
          {/* S2566: the secretary read «one payment, one receipt» and found no button and no reason */}
          {!can('fees', 'update') && can('fees', 'create') && data.totals.open > 0 && (
            <p className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900">
              {L('One payment for the whole family is taken by the accountant or the manager. You can take each child’s payment from', 'الدفعة الواحدة للعيلة كلها بيستلمها المحاسب أو المدير. تقدر تستلم فلوس كل طفل لوحده من')}{' '}
              <a href="/dashboard/fees" className="font-semibold underline">{L('Invoices', 'الفواتير')}</a>.
            </p>
          )}
          {can('fees', 'update') && data.totals.open > 0 && (
            <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
              <p className="text-sm font-semibold">{L('Take a payment for the family', 'استلم دفعة للعيلة')}</p>
              <div className="flex flex-wrap gap-2">
                <input type="number" min={1} className="h-11 w-36 rounded-xl border border-slate-200 px-3" placeholder={L('Amount', 'المبلغ')} value={amount} onChange={(e) => setAmount(e.target.value)} />
                <button type="button" className="h-11 rounded-xl border border-slate-200 px-3 text-sm" onClick={() => setAmount(String(data.totals.late || data.totals.open))}>{data.totals.late ? L('The late part', 'المتأخر') : L('All of it', 'الكل')}</button>
                <select className="h-11 rounded-xl border border-slate-200 px-3 text-sm" value={method} onChange={(e) => setMethod(e.target.value)}>
                  <option value="">{L('Payment method', 'طريقة الدفع')}</option>
                  {(methods ?? []).map((m) => <option key={m.name} value={m.name}>{methodLabel(m.name, L('en', 'ar'))}</option>)}
                </select>
                <button type="button" disabled={pay.isPending} onClick={submit} className="h-11 rounded-xl bg-emerald-600 px-4 text-sm font-semibold text-white">{L('Take it', 'استلم')}</button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  )
}
