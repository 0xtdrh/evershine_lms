'use client'

/** The invoice of a body (company, school, hotel) for its private event (S1194), printed on A4. [id] = the event. */
import { use } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { methodLabel } from '@/lib/fees/method-label'
import { Button } from '@/components/ui/button'
import { I18nProvider, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { PaperFoot } from '@/components/prints/PaperFoot'

interface Doc {
  number: string; issuedAt: string; cancelled: boolean; name: string; contactName: string | null; phone: string | null; note: string | null; title: { en: string; ar: string }; days: { date: string; start: string; end: string }[]; seats: number | null
  amount: number; paid: number; left: number; payments: { direction: string; amount: number; method: string; paidAt: string }[]; accounts: Record<string, unknown>[]
}
const BLUE = '#1B4F8A'

function View({ id }: { id: string }) {
  const { pick, dir, locale } = useI18n()
  const { data: d, error } = useQuery({ queryKey: ['event-invoice', id], queryFn: () => fetchApi<Doc>(`/api/events/${id}/host/document`), retry: false })
  const day = (x: string) => new Date(x.length === 10 ? `${x}T12:00:00Z` : x).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'long', year: 'numeric' })
  const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${pick('EGP', 'جنيه')}`
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0" dir={dir}>
      <style>{'@media print { @page { size: A4; margin: 14mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-3xl justify-center gap-2 px-4 print:hidden"><Button onClick={() => window.print()}><Printer className="me-2 h-4 w-4" />{pick('Print / save as PDF', 'اطبع / احفظ PDF')}</Button><LanguageSwitch /></div>
      {!d ? <p className="text-center text-sm text-gray-600">{error ? (error as Error).message : pick('Loading…', 'بيحمّل…')}</p> : (
        <article className="mx-auto max-w-3xl space-y-6 bg-white p-6 text-sm text-gray-800 shadow sm:p-10 print:shadow-none">
          <header className="flex items-start justify-between gap-4 border-b-2 pb-4" style={{ borderColor: BLUE }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/bglogo.png" alt="TechNova" className="h-16 w-auto" />
            <div className="text-end"><h1 className="text-xl font-bold" style={{ color: BLUE }}>{pick('Invoice', 'فاتورة')}</h1><p dir="ltr" className="font-semibold">{d.number}</p><p className="text-xs text-gray-500">{day(d.issuedAt)}</p></div>
          </header>
          {d.cancelled && <p className="rounded border border-red-300 p-2 text-center font-bold text-red-700">{pick('The event was cancelled', 'الفعالية اتلغت')}</p>}
          <section><p className="text-xs text-gray-500">{pick('To', 'إلى')}</p><p className="text-base font-bold">{d.name}</p><p className="text-gray-600">{[d.contactName, d.phone].filter(Boolean).join(' · ')}</p></section>
          <table className="w-full border-collapse">
            <thead><tr className="text-white" style={{ background: BLUE }}><th className="p-2 text-start">{pick('What', 'البيان')}</th><th className="p-2 text-end">{pick('Amount', 'المبلغ')}</th></tr></thead>
            <tbody><tr className="border-b"><td className="p-2"><b>{pick(d.title.en, d.title.ar)}</b>{d.days.map((x) => <span key={x.date} className="block text-xs text-gray-600">{day(x.date)} · <span dir="ltr">{x.start}–{x.end}</span></span>)}{d.seats && <span className="block text-xs text-gray-600">{pick(`Up to ${d.seats} children`, `لحد ${d.seats} طفل`)}</span>}</td><td className="p-2 text-end align-top font-semibold">{egp(d.amount)}</td></tr></tbody>
          </table>
          <section className="ms-auto w-full max-w-xs space-y-1">
            {d.payments.map((p, i) => <p key={i} className="flex justify-between text-xs text-gray-600"><span>{p.direction === 'OUT' ? pick('Given back', 'اترجع') : pick('Paid', 'اتدفع')} {day(p.paidAt)} · {methodLabel(p.method, locale)}</span><span>{p.direction === 'OUT' ? '−' : ''}{egp(p.amount)}</span></p>)}
            <p className="flex justify-between border-t pt-1 text-base font-bold" style={{ color: BLUE }}><span>{d.left < 0 ? pick('To return', 'نرجّع لكم') : pick('Left to pay', 'المتبقي')}</span><span>{egp(Math.abs(d.left))}</span></p>
          </section>
          <PaperFoot paper="eventInvoice" signed={!d.cancelled} />
          <footer className="border-t pt-3 text-center text-xs text-gray-500">{pick('Thank you for choosing TechNova', 'شكرًا لاختياركم TechNova')}</footer>
        </article>
      )}
    </div>
  )
}

export default function EventInvoicePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <I18nProvider><View id={id} /></I18nProvider>
}
