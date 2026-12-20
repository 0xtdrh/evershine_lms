'use client'

/** S1331: the guest cards of an event (A4, 8 per page) — the child's name and a QR to the passport page. Given before they leave; the page opens fully after the event is closed. */
import { use, useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, LanguageSwitch, useI18n } from '@/lib/i18n/client'

interface Card { id: string; name: string; link: string }

function One({ c, event }: { c: Card; event: string }) {
  const { pick } = useI18n()
  const [qr, setQr] = useState('')
  useEffect(() => { QRCode.toDataURL(c.link, { margin: 1, width: 300, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr('')) }, [c.link])
  return (
    <div data-guest-card className="flex h-[62mm] break-inside-avoid items-center gap-3 overflow-hidden rounded-xl border-2 border-dashed border-indigo-300 p-3">
      <div className="min-w-0 flex-1 space-y-1.5">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/bglogo.png" alt="TechNova" className="h-9 w-auto" />
        <p className="text-xs font-semibold text-indigo-700">{pick('TechNova passport', 'باسبور TechNova')}</p>
        <p className="text-xl font-extrabold leading-tight text-slate-900">{c.name}</p>
        <p className="line-clamp-2 text-xs text-slate-600">{event}</p>
        <p className="text-xs font-semibold text-slate-800">{pick('Scan for the stamp, the certificate and a surprise 🎁', 'امسح الكود: الختم والشهادة ومفاجأة 🎁')}</p>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {qr && <img src={qr} alt={pick('Passport link', 'لينك الباسبور')} className="h-32 w-32 shrink-0" />}
    </div>
  )
}

function View({ id }: { id: string }) {
  const { pick, dir } = useI18n()
  const { data, error, isLoading } = useQuery({ queryKey: ['event-guest-cards', id], queryFn: () => fetchApi<{ event: { en: string; ar: string; date: string }; cards: Card[] }>(`/api/events/${id}/guests`) })
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0" dir={dir}>
      <style>{'@media print { @page { size: A4; margin: 10mm; } body { background: #fff; } }'}</style>
      <div className="mx-auto mb-4 flex max-w-3xl flex-wrap justify-center gap-2 px-4 print:hidden">
        <Button onClick={() => window.print()} disabled={!data?.cards.length}><Printer className="me-2 h-4 w-4" />{pick('Print / save as PDF', 'اطبع / احفظ PDF')}</Button>
        <LanguageSwitch />
      </div>
      {error && <p className="text-center text-sm text-red-600">{(error as Error).message}</p>}
      {isLoading && <p className="text-center text-sm text-slate-500">{pick('Loading…', 'بيحمّل…')}</p>}
      {data && !data.cards.length && <p className="mx-auto max-w-md rounded-xl bg-white p-6 text-center text-slate-600">{pick('No guest is checked in yet. A card is made for every guest after the door check-in.', 'لسه مفيش ضيف اتسجّل حضوره. الكارت بيتعمل لكل ضيف بعد تسجيل الدخول على الباب.')}</p>}
      {data && data.cards.length > 0 && (
        <div className="mx-auto grid max-w-[190mm] gap-[4mm] bg-white p-4 print:p-0 sm:grid-cols-2 print:grid-cols-2" data-document-page>
          {data.cards.map((c) => <One key={c.id} c={c} event={pick(data.event.en, data.event.ar)} />)}
        </div>
      )}
    </div>
  )
}

export default function EventGuestCardsPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  return <I18nProvider><View id={id} /></I18nProvider>
}
