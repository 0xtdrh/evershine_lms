'use client'

/** Partners B4: the contract DRAFT per way of working — printable (browser print = PDF), outside the dashboard. A lawyer reviews it before signing. */

import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, L } from '@/lib/i18n/client'
import { PaperFoot } from '@/components/prints/PaperFoot'

interface Draft { partner: string; address: string | null; contact: string | null; today: string; title: string; sections: { heading: string; clauses: string[] }[] }

function View({ id }: { id: string }) {
  const { data: d, error } = useQuery({ queryKey: ['partner-contract-draft', id], queryFn: () => fetchApi<Draft>(`/api/partners/${id}/health?contract=1`) })
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0">
      <style>{'@media print { @page { size: A4; margin: 14mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-3xl justify-center gap-2 px-4 print:hidden">
        <Button onClick={() => window.print()}><Printer className="h-4 w-4" />{L('Print / PDF', 'اطبع / PDF')}</Button>
      </div>
      {error && <p className="text-center text-sm text-rose-700">{(error as Error).message}</p>}
      {d && (
        <div data-document-page dir="rtl" className="mx-auto max-w-3xl bg-white p-8 text-slate-900 shadow print:max-w-none print:p-0 print:shadow-none">
          <div className="flex items-center justify-between border-b border-slate-200 pb-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/bglogo.png" alt="TechNova" className="h-12" />
            <p className="rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">مسودة — تُراجع من محامٍ قبل التوقيع</p>
          </div>
          <h1 className="mt-6 text-center text-xl font-bold">{d.title}</h1>
          <p className="mt-4 text-sm leading-7">
            إنه في يوم <bdi>{d.today}</bdi> تم الاتفاق بين: <b>TechNova</b> (طرف أول)، و<b>{d.partner}</b>{d.address ? ` — ${d.address}` : ''}{d.contact ? `، ويمثلها ${d.contact}` : ''} (طرف ثانٍ)، على الآتي:
          </p>
          {d.sections.map((s, i) => (
            <section key={i} className="mt-6 break-inside-avoid">
              <h2 className="text-base font-bold">{s.heading}</h2>
              <ol className="mt-2 list-decimal space-y-2 pe-0 ps-5 text-sm leading-7">{s.clauses.map((c, j) => <li key={j}>{c}</li>)}</ol>
            </section>
          ))}
          <div className="mt-12 grid grid-cols-2 gap-8 text-sm">
            <div><p className="font-semibold">الطرف الأول — TechNova</p><p className="mt-10 border-t border-slate-300 pt-1 text-slate-500">التوقيع والتاريخ</p></div>
            <div><p className="font-semibold">الطرف الثاني — {d.partner}</p><p className="mt-10 border-t border-slate-300 pt-1 text-slate-500">التوقيع والتاريخ</p></div>
          </div>
          <PaperFoot paper="partnerContract" />
        </div>
      )}
    </div>
  )
}

export default function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <I18nProvider><View id={id} /></I18nProvider>
}
