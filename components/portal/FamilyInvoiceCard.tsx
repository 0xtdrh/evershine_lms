'use client'

/** Batch B (owner 5/12): the parent home — everything the family has to pay, on one sheet (with the instalment parts). */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Receipt } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { FamilySheet, type Sheet } from '@/components/fees/FamilySheet'

export function FamilyInvoiceCard() {
  useI18n()
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['my-family-invoice'], queryFn: () => fetchApi<Sheet>('/api/guardian-portal/family-invoice'), staleTime: 60_000, retry: false })
  if (!data || data.totals.open <= 0) return null
  return (
    <section className={`rounded-2xl border p-4 ${data.totals.late ? 'border-rose-200 bg-rose-50' : 'border-slate-200 bg-white'}`} data-testid="family-invoice-card">
      <button type="button" onClick={() => setOpen(!open)} className="flex w-full items-center gap-2 text-start">
        <Receipt className="h-5 w-5 text-indigo-600" />
        <span className="flex-1">
          <span className="block font-bold text-slate-900">{L('Family invoice', 'فاتورة العيلة')}</span>
          <span className="block text-xs text-slate-600">{L(`${data.totals.open} EGP to pay`, `${data.totals.open} ج.م مطلوب`)}{data.totals.late ? L(` · ${data.totals.late} late`, ` · ${data.totals.late} متأخر`) : ''}</span>
        </span>
        <span className="text-xs text-indigo-700">{open ? L('Close', 'اقفل') : L('Details', 'التفاصيل')}</span>
      </button>
      {open && <div className="mt-3"><FamilySheet sheet={data} /><button type="button" onClick={() => window.print()} className="mt-2 text-xs text-indigo-700 underline print:hidden">{L('Print', 'اطبع')}</button></div>}
    </section>
  )
}
