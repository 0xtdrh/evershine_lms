'use client'

/** Batch B (owner 5/12): the family receipt — one family payment split over the children's invoices (each line = its own receipt). */
import { use } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, useI18n } from '@/lib/i18n/client'

type R = { ref: string; date: string; method: string; total: number; lines: { id: string; receipt: string | null; invoice: string; label: string; student: string; amount: number }[] }

function View({ refId }: { refId: string }) {
  useI18n()
  const { data, error } = useQuery({ queryKey: ['family-receipt', refId], queryFn: () => fetchApi<R>(`/api/family-invoice/receipt/${refId}`) })
  if (error) return <p className="p-6 text-sm text-rose-600">{(error as Error).message}</p>
  if (!data) return <p className="p-6 text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  return (
    <main className="keep-light mx-auto max-w-md space-y-4 bg-white p-6 text-sm text-slate-900" data-document-page>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src="/brand/bglogo.png" alt="TechNova" className="mx-auto h-12 w-auto" />
      <h1 className="text-center text-lg font-bold">{L('Family receipt', 'إيصال العيلة')}</h1>
      <p className="text-center text-xs text-slate-500">{data.ref} · {new Date(data.date).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo' })} · {data.method}</p>
      <table className="w-full text-sm">
        <tbody>
          {data.lines.map((l) => (
            <tr key={l.id} className="border-b border-slate-100">
              <td className="py-2"><b>{l.student}</b><br /><span className="text-xs text-slate-500">{l.label} · {l.invoice}{l.receipt ? ` · ${l.receipt}` : ''}</span></td>
              <td className="py-2 text-end font-semibold">{l.amount.toLocaleString('en-US')} {L('EGP', 'ج.م')}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="flex justify-between border-t border-slate-300 pt-2 text-base font-bold"><span>{L('Total', 'الإجمالي')}</span><span>{data.total.toLocaleString('en-US')} {L('EGP', 'ج.م')}</span></p>
      <div className="flex justify-center gap-2 print:hidden">
        <button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-1 rounded-xl bg-slate-900 px-4 font-semibold text-white"><Printer className="h-4 w-4" /> {L('Print', 'اطبع')}</button>
        <Link href="/dashboard" className="inline-flex min-h-10 items-center rounded-xl border border-slate-200 px-4">{L('Back', 'رجوع')}</Link>
      </div>
    </main>
  )
}

export default function FamilyReceiptPage({ params }: { params: Promise<{ ref: string }> }) {
  const { ref } = use(params)
  return <I18nProvider><View refId={ref} /></I18nProvider>
}
