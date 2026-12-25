'use client'

/** Advances: asked, approved by another person (= handed over), taken back in equal parts by the sheet. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MonthInput, monthName } from '@/components/ui/month-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import { addMonths } from '@/lib/payroll/rules'
import { cardClass, egp, Field, selectClass, send, thisYm, type DealsData } from './shared'

interface Row { id: string; userId: string; name: string; amount: number; months: number; startYm: string; note: string | null; status: 'PENDING' | 'APPROVED'; back: number; mine: boolean }

export function Advances() {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const blank = { userId: '', amount: '', months: '1', startYm: thisYm(), method: 'Cash', note: '' }
  const [f, setF] = useState(blank)
  const { data, isError, refetch } = useQuery({ queryKey: ['pay-advances'], queryFn: () => fetchApi<Row[]>('/api/payroll/advances') })
  const people = useQuery({ queryKey: ['pay-deals'], queryFn: () => fetchApi<DealsData>('/api/payroll/deals') }).data?.people.filter((p) => !p.left) ?? []
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['pay-advances'] }); void qc.invalidateQueries({ queryKey: ['payroll'] }) }
  const each = Math.ceil(Number(f.amount || 0) / Math.max(1, Number(f.months || 1)))
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {can('salaries', 'create') && <section className={`${cardClass} space-y-2 self-start`}>
        <h3 className="font-bold text-slate-900">{L('New advance', 'سلفة جديدة')}</h3>
        <Field label={L('Who', 'مين')}><select className={selectClass} value={f.userId} onChange={(e) => setF({ ...f, userId: e.target.value })}><option value="">{L('Choose', 'اختار')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2"><Field label={L('Amount (EGP)', 'المبلغ (ج.م)')}><Input className="h-11" inputMode="decimal" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} /></Field><Field label={L('Taken back over (months)', 'تتخصم على كام شهر')}><Input className="h-11" inputMode="numeric" value={f.months} onChange={(e) => setF({ ...f, months: e.target.value })} /></Field>
          <Field label={L('First month', 'أول شهر خصم')}><MonthInput value={f.startYm} min={thisYm()} max={addMonths(thisYm(), 12)} onChange={(startYm) => setF({ ...f, startYm })} className="h-11 w-full" /></Field><Field label={L('Handed over by', 'تتدفع إزاي')}><PaymentMethodSelect value={f.method} onValueChange={(method) => setF({ ...f, method })} /></Field></div>
        <Field label={L('Note', 'ملاحظة')}><Input className="h-11" value={f.note} maxLength={300} onChange={(e) => setF({ ...f, note: e.target.value })} /></Field>
        {each > 0 && <p className="text-sm text-slate-700">{L(`${egp(each)} a month from ${monthName(f.startYm, false)}`, `${egp(each)} كل شهر من ${monthName(f.startYm, true)}`)}</p>}
        <Button className="h-11 w-full" disabled={!f.userId || !(Number(f.amount) > 0)} onClick={async () => { if (await send('/api/payroll/advances', 'POST', f)) { setF(blank); refresh() } }}>{L('Save', 'احفظ')}</Button>
      </section>}
      <div className="space-y-2">
        {isError ? <ListEmpty title="" failed onRetry={() => refetch()} /> : data && !data.length ? <ListEmpty title={L('No advances', 'مفيش سلف')} /> : null}
        {(data ?? []).map((r) => (
          <article key={r.id} className={cardClass}>
            <header className="flex justify-between gap-2"><h3 className="font-bold text-slate-900">{r.name}</h3><b>{egp(r.amount)}</b></header>
            <p className="text-xs text-slate-600">{L(`${r.months} month(s) from ${monthName(r.startYm, false)}`, `على ${r.months} شهر من ${monthName(r.startYm, locale === 'ar')}`)}{r.note ? ` · ${r.note}` : ''}</p>
            {r.status === 'APPROVED' ? <><div className="mt-2 h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-emerald-500" style={{ width: `${Math.min(100, (r.back / r.amount) * 100)}%` }} /></div><p className="mt-1 text-xs text-slate-600">{r.back >= r.amount ? L('Paid back', 'اتسددت') : L(`Left: ${egp(r.amount - r.back)}`, `باقي ${egp(r.amount - r.back)}`)}</p></>
              : <div className="mt-2 flex flex-wrap items-center gap-2"><StatusPill tone="wait">{L('Waits for approval', 'مستنية موافقة')}</StatusPill>{can('salaries', 'approve') && <>{!r.mine && <Button size="sm" className="h-11" onClick={async () => { if (await send('/api/payroll/advances', 'PATCH', { id: r.id, ok: true }, L('Approved: hand it over', 'اتوافق عليها: سلّمها'))) refresh() }}>{L('Approve and hand over', 'وافق وسلّمها')}</Button>}<Button size="sm" variant="outline" className="h-11 bg-white" onClick={async () => { if (await send('/api/payroll/advances', 'PATCH', { id: r.id, ok: false }, L('Refused', 'اترفضت'))) refresh() }}>{L('Refuse', 'ارفض')}</Button></>}</div>}
          </article>
        ))}
      </div>
    </div>
  )
}
