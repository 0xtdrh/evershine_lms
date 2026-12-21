'use client'

/**
 * S1396: the report a sponsor / partner gets after the event, one A4 to print or save as PDF, with a WhatsApp message beside it.
 * ?partner=<partnerId>. Photos are OFF until the team ticks them (only children whose families agreed are offered).
 */
import { use, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { MessageCircle, Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { I18nProvider, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import type { sponsorReport } from '@/lib/events/sponsor-report'

type Data = Awaited<ReturnType<typeof sponsorReport>>

const Logo = ({ h }: { h: string }) => (
  <span className={`relative block aspect-[256/172] overflow-hidden ${h}`}>
    {/* eslint-disable-next-line @next/next/no-img-element */}
    <img src="/brand/bglogo.png" alt="TechNova" className="absolute left-[-48%] top-[-100.6%] w-[195.3%] max-w-none" />
  </span>
)

function waPhone(p: string | null) {
  const d = (p ?? '').replace(/\D/g, '')
  if (!d) return null
  return d.startsWith('20') ? d : d.startsWith('0') ? `2${d}` : `20${d}`
}

function View({ id, partnerId }: { id: string; partnerId: string }) {
  const { pick, dir } = useI18n()
  const [shown, setShown] = useState<string[]>([])
  const { data: d, error, isLoading } = useQuery({ queryKey: ['event-sponsor', id, partnerId], queryFn: () => fetchApi<Data>(`/api/events/${id}/partners/report?partnerId=${encodeURIComponent(partnerId)}`) })
  const date = (s: string) => new Date(`${s}T12:00:00Z`).toLocaleDateString(dir === 'rtl' ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' })
  if (isLoading) return <p className="p-10 text-center text-slate-500">{pick('Loading…', 'جاري التحميل…')}</p>
  if (error || !d) return <p className="p-10 text-center text-rose-700">{(error as Error)?.message ?? pick('Not found', 'مش موجود')}</p>
  const n = d.numbers
  const when = d.event.days.length > 1 ? `${date(d.event.days[0].date)} – ${date(d.event.days.at(-1)!.date)}` : date(d.event.days[0]?.date ?? '')
  const tiles: { v: string | number; en: string; ar: string; show: boolean }[] = [
    { v: n.views, en: 'opened the event page', ar: 'فتحوا صفحة الفعالية', show: n.views > 0 },
    { v: n.children, en: 'children booked', ar: 'طفل حجز', show: true },
    { v: n.came, en: 'children came', ar: 'طفل حضر', show: true },
    { v: n.rating != null ? `${n.rating}/5` : '—', en: `families' rating (${n.rated})`, ar: `تقييم العيلات (${n.rated})`, show: n.rated > 0 },
  ]
  const theirs = n.theirBooked > 0 || n.theirViews > 0
  const msg = pick(
    `Hello ${d.partner.contactName ?? d.partner.name}, thank you for being with us in «${d.event.title.en}». ${n.came} children came${theirs ? `, ${n.theirCame} of them through you` : ''}${n.rating != null ? `, and the families rated it ${n.rating}/5` : ''}. The full report is attached. — TechNova`,
    `أهلاً ${d.partner.contactName ?? d.partner.name}، شكرًا إنكم كنتم معانا في «${d.event.title.ar}». حضر ${n.came} طفل${theirs ? `، منهم ${n.theirCame} عن طريقكم` : ''}${n.rating != null ? `، والعيلات قيّموها ${n.rating} من 5` : ''}. التقرير كامل مرفق. — TechNova`,
  )
  const phone = waPhone(d.partner.phone)
  return (
    <div className="keep-light min-h-screen bg-gray-100 py-6 print:bg-white print:py-0" dir={dir}>
      <div className="mx-auto mb-4 max-w-3xl space-y-3 px-4 print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h1 className="text-lg font-semibold text-slate-900">{pick('Report for the partner', 'تقرير للشريك')}</h1>
          <div className="flex items-center gap-2"><LanguageSwitch /><Button size="sm" onClick={() => window.print()}><Printer className="me-1 h-4 w-4" /> {pick('Print / PDF', 'اطبع / PDF')}</Button>
            {phone && <Button size="sm" variant="outline" asChild><a href={`https://wa.me/${phone}?text=${encodeURIComponent(msg)}`} target="_blank" rel="noreferrer"><MessageCircle className="me-1 h-4 w-4" /> {pick('WhatsApp', 'واتساب')}</a></Button>}
          </div>
        </div>
        <p className="text-xs text-slate-600">{pick('Save it as PDF, then send it with the WhatsApp message. No price, mobile or child\'s full name is in it.', 'احفظه PDF وابعته مع رسالة الواتساب. مفيهوش أسعار ولا موبايلات ولا اسم طفل كامل.')}</p>
        {d.photosOn === false && <p className="text-xs text-slate-500">{pick('Children\'s photos are off (events › partners › packages).', 'صور الأطفال مقفولة (الفعاليات › الشركا › الباقات).')}</p>}
        {d.photos.length > 0 && (
          <div className="rounded-xl bg-white p-3">
            <p className="mb-2 text-sm text-slate-700">{pick('Photos (only children whose families agreed). Tick the ones to put in the report:', 'الصور (أطفال عيلاتهم وافقت بس). علّم على اللي تحطها في التقرير:')}</p>
            <div className="flex flex-wrap gap-2">{d.photos.map((k) => { const on = shown.includes(k); return (
              <button key={k} type="button" aria-pressed={on} onClick={() => setShown(on ? shown.filter((x) => x !== k) : [...shown, k].slice(0, 6))} className={`overflow-hidden rounded-lg border-2 ${on ? 'border-indigo-600' : 'border-transparent opacity-70'}`}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={`/api/events/${id}/marketing/photo?key=${encodeURIComponent(k)}`} alt="" className="h-16 w-24 object-cover" />
              </button>) })}</div>
          </div>
        )}
      </div>

      <div data-document-page className="mx-auto max-w-[190mm] space-y-5 bg-white p-8 print:p-4">
        <header className="flex items-center justify-between gap-4 border-b border-slate-200 pb-4">
          <Logo h="h-14" />
          {d.partner.logo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={d.partner.logo} alt={d.partner.name} className="h-14 w-auto max-w-[45mm] object-contain" />
          )}
        </header>
        <div>
          <p className="text-sm text-slate-500">{pick('Thank you', 'شكرًا')} {d.partner.name} · {d.partner.roles.map((r) => pick(r.en, r.ar)).join(' · ')}</p>
          <h2 className="text-2xl font-bold text-slate-900">{pick(d.event.title.en, d.event.title.ar)}</h2>
          <p className="text-sm text-slate-600">{when}{d.event.place ? ` · ${d.event.place.includes(' · ') ? pick(d.event.place.split(' · ')[0], d.event.place.split(' · ')[1]) : d.event.place}` : ''}</p>
        </div>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {tiles.filter((t) => t.show).map((t) => (
            <div key={t.en} className="rounded-xl bg-indigo-50 p-3 text-center"><p className="text-2xl font-bold text-indigo-800">{t.v}</p><p className="text-xs text-slate-600">{pick(t.en, t.ar)}</p></div>
          ))}
        </div>
        {theirs && (
          <section className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-900">
            <b>{pick('Through you', 'عن طريقكم')}</b>: {pick(`${n.theirViews} opened your link · ${n.theirBooked} children booked · ${n.theirCame} came`, `${n.theirViews} فتحوا اللينك بتاعكم · ${n.theirBooked} طفل حجز · ${n.theirCame} حضر`)}
          </section>
        )}
        {d.partner.pack && (
          <section className="space-y-1 text-sm">
            <b>{pick('Your package', 'باقتكم')}: {pick(d.partner.pack.name.en, d.partner.pack.name.ar)}</b>
            <ul className="list-inside list-disc text-slate-700">{d.partner.pack.benefits.map((b) => <li key={b}>✓ {b}</li>)}{d.partner.logoShown && <li>✓ {pick('Your logo on the event page, tickets, certificates and posters', 'اللوجو بتاعكم على صفحة الفعالية والتذاكر والشهادات والبوسترات')}</li>}</ul>
          </section>
        )}
        {d.words.length > 0 && (
          <section className="space-y-2">
            <b className="text-sm">{pick('What the families said', 'العيلات قالت إيه')}</b>
            {d.words.map((w, i) => <blockquote key={i} className="rounded-lg bg-slate-50 p-2 text-sm text-slate-700">«{w.note}» <span className="text-xs text-slate-500">— {w.name} · {'★'.repeat(w.rating)}</span></blockquote>)}
          </section>
        )}
        {shown.length > 0 && (
          <section className="grid grid-cols-3 gap-2">
            {shown.map((k) => (
              // eslint-disable-next-line @next/next/no-img-element
              <img key={k} src={`/api/events/${id}/marketing/photo?key=${encodeURIComponent(k)}`} alt="" className="aspect-[4/3] w-full rounded-lg object-cover" />
            ))}
          </section>
        )}
        <footer className="border-t border-slate-200 pt-3 text-center text-xs text-slate-500">{pick('We would love to do the next one together. — TechNova', 'نتمنى نعمل الجاية سوا. — TechNova')}</footer>
      </div>
    </div>
  )
}

export default function EventSponsorReportPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ partner?: string }> }) {
  const { id } = use(params)
  const { partner } = use(searchParams)
  return <I18nProvider><View id={id} partnerId={partner ?? ''} /></I18nProvider>
}
