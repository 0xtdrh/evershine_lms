'use client'
/** KITS STAGE 1: one unit — where it is now, its parts, what is missing, the one next action, selling / renting, and the full history. */
import Link from 'next/link'
import { use, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { L, useI18n } from '@/lib/i18n/client'
import { UnitView } from '@/components/inventory/UnitView'
import type { Place, UnitDetail } from '@/components/inventory/shared'
import { Loader2, PackageOpen } from 'lucide-react'

export default function UnitPage({ params }: { params: Promise<{ id: string }> }) {
  useI18n()
  const { id } = use(params)
  const unit = useQuery({ queryKey: ['inventory', 'unit', id], queryFn: () => fetchApi<UnitDetail>(`/api/inventory/units/${encodeURIComponent(id)}`) })
  const head = useQuery({ queryKey: ['inventory', 'head'], queryFn: () => fetchApi<{ places: Place[]; staff: { id: string; name: string }[] }>('/api/inventory') })
  return (
    <PageFrame>
      <PageHeader icon={PackageOpen} title={unit.data ? `${unit.data.code} · ${L(unit.data.itemEn || unit.data.itemAr, unit.data.itemAr)}` : L('Unit', 'الوحدة')}
        help={L('Where it is, who has it, what is missing, and everything that happened to it.', 'هي فين، مع مين، ناقص إيه، وكل اللي حصل لها.')}
        more={[{ label: L('Back to the stock', 'رجوع للمخزون'), href: '/dashboard/inventory?tab=units' }, ...(unit.data ? [{ label: L('Print its QR label', 'اطبع ملصق الـ QR'), href: `/reports/inventory-labels?ids=${unit.data.id}` }] : [])]} />
      {unit.isLoading ? <Loader2 className="h-6 w-6 animate-spin" /> : unit.error || !unit.data ? <ListEmpty icon={PackageOpen} title={(unit.error as Error)?.message ?? L('Not found', 'مش موجودة')} failed /> : (
        <div className="space-y-4">
          <UnitView unit={unit.data} places={head.data?.places ?? []} staff={head.data?.staff ?? []} onDone={() => unit.refetch()} />
          {unit.data.canSell && (unit.data.prices.sale || unit.data.prices.rent) ? <Sell unit={unit.data} /> : null}
        </div>
      )}
    </PageFrame>
  )
}

/** Owner decision 2: a normal invoice from the front desk. A price that is empty = that way is closed (decision 3). */
function Sell({ unit }: { unit: UnitDetail }) {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [studentId, setStudent] = useState('')
  const [mode, setMode] = useState<'SALE' | 'RENT'>(unit.prices.sale ? 'SALE' : 'RENT')
  const [months, setMonths] = useState('1')
  const [withDeposit, setDeposit] = useState(false)
  const kids = useQuery({ queryKey: ['inventory', 'kids', q], enabled: q.trim().length >= 2, queryFn: () => fetchApi<{ id: string; title: string; sub?: string; kind: string }[]>(`/api/search?q=${encodeURIComponent(q)}`) })
  const sell = useMutation({
    mutationFn: () => fetchApi<{ invoiceId: string; total: number }>(`/api/inventory/units/${unit.id}/sell`, { method: 'POST', body: JSON.stringify({ studentId, mode, months: Number(months) || 1, withDeposit }) }),
    onSuccess: (r) => { notify.success(L(`Invoice made (${r.total} EGP) — pay it like any invoice`, `الفاتورة اتعملت (${r.total} ج.م) — تتدفع زي أي فاتورة`)); qc.invalidateQueries({ queryKey: ['inventory'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <section className="space-y-2 rounded-lg border border-slate-200 p-3 text-sm">
      <h3 className="font-semibold">{L('Sell or rent to a child (a normal invoice)', 'بيع أو إيجار لطفل (فاتورة عادية)')}</h3>
      <div className="flex gap-2">
        {unit.prices.sale ? <Button size="sm" variant={mode === 'SALE' ? 'default' : 'outline'} onClick={() => setMode('SALE')}>{L(`Sell · ${unit.prices.sale}`, `بيع · ${unit.prices.sale}`)}</Button> : null}
        {unit.prices.rent ? <Button size="sm" variant={mode === 'RENT' ? 'default' : 'outline'} onClick={() => setMode('RENT')}>{L(`Rent · ${unit.prices.rent} / month`, `إيجار · ${unit.prices.rent} / شهر`)}</Button> : null}
      </div>
      {mode === 'RENT' && <div className="flex items-center gap-2"><Input className="w-20" inputMode="numeric" value={months} onChange={(e) => setMonths(e.target.value.replace(/\D/g, ''))} />{L('month(s)', 'شهر')}{unit.prices.deposit ? <label className="flex items-center gap-1"><input type="checkbox" checked={withDeposit} onChange={(e) => setDeposit(e.target.checked)} />{L(`+ deposit ${unit.prices.deposit}`, `+ تأمين ${unit.prices.deposit}`)}</label> : null}</div>}
      <Input placeholder={L('Child name or registration number', 'اسم الطفل أو رقم التسجيل')} value={q} onChange={(e) => { setQ(e.target.value); setStudent('') }} />
      <ul className="max-h-40 overflow-y-auto">{(kids.data ?? []).filter((k) => k.kind === 'student').map((k) => <li key={k.id}><button className={`w-full p-1 text-start ${studentId === k.id ? 'bg-blue-50 font-semibold' : ''}`} onClick={() => setStudent(k.id)}>{k.title} <span className="text-xs text-slate-500">{k.sub}</span></button></li>)}</ul>
      <Button disabled={!studentId || sell.isPending} onClick={() => sell.mutate()}>{sell.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Make the invoice', 'اعمل الفاتورة')}</Button>
      <p className="text-xs text-slate-500">{L('Then pay it from the child\'s invoices like any invoice.', 'وبعدين ادفعها من فواتير الطفل زي أي فاتورة.')} <Link className="text-blue-700" href="/dashboard/accountant/fees">{L('Collection', 'التحصيل')}</Link></p>
    </section>
  )
}
