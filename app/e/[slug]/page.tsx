'use client'

/**
 * Events (owner 18/12, S1292): the public page of an event — /e/<slug>. What, when, where, ages, price, seats left,
 * terms; the «Book» button opens the event's booking form (forms system: family account by mobile, children, consent).
 * Light colours always, Arabic and English.
 */
import { use, useEffect, useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, MapPin, Users } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Countdown } from '@/components/spotlight/SpotlightView'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import type { Trip } from '@/lib/events/special-input'
import { PartnerLogos, type ShownPartner } from '@/components/events/partners/PartnerLogos'
import { GROUP_TEXT, KIND_ICON, KIND_TEXT, dayText, money, unitText } from '@/components/events/labels'

interface Pub {
  partners?: ShownPartner[]; payAt?: string | null
  slug: string; kind: string; status: string; title: { en: string; ar: string }; description: { en: string | null; ar: string | null }
  lang: string; isPrivate: boolean; trip: Trip | null; kit: { items: string | null; fee: number } | null; tickets: { groupMin: number | null; groupPct: number | null; siblingPct: number | null }
  days: { date: string; start: string; end: string; isShow: boolean; goal: string | null }[]; place: { kind: string; name: string | null; address: string | null }
  age: { from: number | null; to: number | null }; seatsLeft: number | null; waitingList: boolean
  prices: { who: string; group: string; label: { en: string | null; ar: string | null }; amount: number; unit: string; packDays: number | null }[]
  terms: { en: string | null; ar: string | null }; open: boolean; formSlug: string | null; inviter?: string | null
  headline: { en: string | null; ar: string | null }; offer: { pct: number; why: string; until: string | null } | null; seats: { en: string; ar: string } | null
  photos: number[]; reviews: { name: string; rating: number; note: string }[]; faq: { qAr: string; qEn: string; aAr: string; aEn: string }[]; startsAt: string
}

/** A photo whose family took its yes back since the page opened leaves no empty box. */
function Photo({ src }: { src: string }) {
  const [gone, setGone] = useState(false)
  if (gone) return null
  // eslint-disable-next-line @next/next/no-img-element
  return <img loading="lazy" src={src} alt={L('A photo from a past event', 'صورة من فعالية فاتت')} onError={() => setGone(true)} className="h-40 w-56 shrink-0 snap-start rounded-2xl object-cover" />
}

function View({ slug }: { slug: string }) {
  const { setLocale } = useI18n()
  const q = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const preview = q.get('preview') === '1'
  const gp = /^[A-Z2-9]{8}$/.test(q.get('gp') ?? '') ? q.get('gp')! : null
  // where the visitor came from goes on with him to the booking form
  const src = gp ? `GP:${gp}` : q.get('src')
  const { data: e, isLoading, error } = useQuery({ queryKey: ['public-event', slug, preview, src], queryFn: () => {
    const p = new URLSearchParams(preview ? { preview: '1' } : {})
    if (gp) p.set('gp', gp); else if (src) p.set('src', src.slice(0, 40))
    // a visit is counted once per tab and channel
    const seen = `ev-seen:${slug}:${src ?? ''}`
    try { if (!preview && !sessionStorage.getItem(seen)) { sessionStorage.setItem(seen, '1'); p.set('v', '1') } } catch { /* private window: not counted */ }
    return fetchApi<Pub>(`/api/public/events/${slug}${p.size ? `?${p}` : ''}`)
  }, retry: false, staleTime: 60_000 })
  useEffect(() => { if (e) document.title = `${L(e.title.en, e.title.ar)} · TechNova` }, [e])
  // S1195: a visitors' event opens in English, unless this person chose a language before
  useEffect(() => { if (e?.lang === 'EN' && !/(?:^|; )tn-lang=/.test(document.cookie)) setLocale('en') }, [e?.lang, setLocale])
  return (
    <div className="keep-light min-h-screen bg-gradient-to-b from-indigo-50 to-slate-50 px-4 pb-8 pt-4">
      <div className="mx-auto max-w-lg space-y-4">
        <div className="flex items-center justify-between">
          <Link href="/" aria-label="TechNova">{/* eslint-disable-next-line @next/next/no-img-element */}<img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto" /></Link>
          <LanguageSwitch />
        </div>
        {isLoading && <PageSkeleton variant="form" rows={4} />}
        {error && !e && <div className="rounded-3xl border border-slate-200 bg-white p-6 text-center text-slate-600">{L('This event was not found.', 'الفعالية دي مش موجودة.')}</div>}
        {e && (
          <article className="space-y-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
            {e.status === 'DRAFT' && <p className="rounded-xl bg-amber-100 p-2 text-center text-sm font-semibold text-amber-900">{L('Preview — not published yet. Families do not see it.', 'معاينة — لسه مش منشورة، والعيلات مش شايفاها.')}</p>}
            <p className="text-sm text-indigo-700">{KIND_ICON[e.kind]} {KIND_TEXT()[e.kind]}</p>
            {e.inviter && <p className="rounded-2xl bg-amber-100 p-3 text-center font-semibold text-amber-900">🤝 {L(`${e.inviter} invites you to come!`, `${e.inviter} عازمك تيجي!`)}</p>}
            <h1 className="text-2xl font-bold text-slate-900">{L(e.headline.en || e.title.en, e.headline.ar || e.title.ar)}</h1>
            {(e.headline.ar || e.headline.en) && <p className="text-sm font-medium text-slate-600">{L(e.title.en, e.title.ar)}</p>}
            {e.open && e.status === 'PUBLISHED' && <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">{L('Starts in', 'هتبدأ بعد')} <Countdown to={e.startsAt} />{e.seats && <b className="rounded-full bg-rose-100 px-2 py-0.5 text-xs text-rose-800">{L(e.seats.en, e.seats.ar)}</b>}</p>}
            {(e.description.ar || e.description.en) && <p className="whitespace-pre-line text-slate-700">{L(e.description.en || e.description.ar || '', e.description.ar || e.description.en || '')}</p>}
            <ul className="space-y-1 text-sm text-slate-700">
              {e.days.map((d) => <li key={d.date}>📅 {dayText(d.date)} · {d.start}–{d.end}{d.isShow && <b className="text-violet-700"> · 🎤 {L('the show for families', 'عرض المشاريع للعيلات')}</b>}{d.goal && <span className="block ps-6 text-xs text-slate-500">{d.goal}</span>}</li>)}
              {e.trip && (e.trip.meetPlace || e.trip.meetAt) && <li>🚌 {L('We meet', 'التجمّع')}: {[e.trip.meetPlace, e.trip.meetAt].filter(Boolean).join(' ')}{e.trip.backAt ? ` · ${L('back at', 'الرجوع')} ${e.trip.backAt}` : ''}</li>}
              {e.trip?.bring && <li>🎒 {L('Bring', 'هاتوا')}: {e.trip.bring}</li>}
              {e.kit && <li>📦 {L('A tools box reaches your house', 'شنطة أدوات بتوصل البيت')}{e.kit.items ? `: ${e.kit.items}` : ''}{e.kit.fee ? ` (${L('delivery', 'توصيل')} ${money(e.kit.fee)})` : ''}</li>}
              <li className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {e.place.kind === 'ONLINE' ? L('Online (the link reaches you after booking)', 'أونلاين (اللينك بيوصلكم بعد الحجز)') : [e.place.name, e.place.address].filter(Boolean).join(' — ')}</li>
              {(e.age.from || e.age.to) && <li className="flex items-center gap-1"><Users className="h-4 w-4" /> {L(`Ages ${e.age.from ?? '…'}–${e.age.to ?? '…'}`, `من سن ${e.age.from ?? '…'} لـ ${e.age.to ?? '…'}`)}</li>}
            </ul>
            <div className="rounded-2xl bg-slate-50 p-3 text-sm">
              {e.isPrivate ? <b>{L('You are invited 🎉', 'إنتو معزومين 🎉')}</b> : !e.prices.length ? <b>{L('Free', 'مجانًا')}</b> : e.prices.map((p, i) => (
                <p key={i}>{p.who === 'ADULT' ? L('Adult', 'كبير') : L('Child', 'طفل')}{p.group !== 'ANY' ? ` (${GROUP_TEXT()[p.group]})` : ''}: <b>{p.amount ? money(p.amount) : L('Free', 'مجانًا')}</b>{unitText(p) ? ` / ${unitText(p)}` : ''}</p>
              ))}
              {!!e.tickets.siblingPct && <p className="mt-1 text-xs font-semibold text-emerald-700">👫 {L(`${e.tickets.siblingPct}% off for each brother or sister after the first`, `خصم ${e.tickets.siblingPct}% لكل أخ أو أخت بعد الأول`)}</p>}
              {!!e.tickets.groupMin && <p className="text-xs font-semibold text-emerald-700">👥 {L(`${e.tickets.groupPct}% off from ${e.tickets.groupMin} children in one booking`, `خصم ${e.tickets.groupPct}% من ${e.tickets.groupMin} أطفال في حجز واحد`)}</p>}
            </div>
            {e.payAt && e.prices.some((p) => p.amount > 0) && <p className="rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">💵 {L(`You pay at ${e.payAt}.`, `الدفع عند ${e.payAt}.`)}</p>}
            {e.offer && e.open && e.prices.some((p) => p.amount > 0) && <p className="rounded-2xl bg-amber-100 p-3 text-center text-sm font-semibold text-amber-900">🎁 {e.offer.why === 'EARLY' ? L(`${e.offer.pct}% off if you book until ${dayText(e.offer.until!)}`, `خصم ${e.offer.pct}% لو حجزت لحد ${dayText(e.offer.until!)}`) : e.offer.why === 'FRIEND' ? L(`${e.offer.pct}% off for a new friend, taken off by itself when you book`, `خصم ${e.offer.pct}% للصاحب الجديد، بيتخصم لوحده وإنت بتحجز`) : L(`${e.offer.pct}% off, taken off by itself when you book`, `خصم ${e.offer.pct}%، بيتخصم لوحده وإنت بتحجز`)}</p>}
            {!e.seats && e.seatsLeft !== null && <p className="text-sm text-slate-600">{e.seatsLeft > 0 ? L(`${e.seatsLeft} seats left`, `فاضل ${arCount(e.seatsLeft, AR_NOUN.place)}`) : e.waitingList ? L('Full — the waiting list is open', 'كاملة — قائمة الانتظار مفتوحة') : L('Full', 'كاملة')}</p>}
            {(e.terms.ar || e.terms.en) && <details id="terms" className="rounded-xl border border-slate-200 p-3 text-sm"><summary className="cursor-pointer font-medium">{L('Event terms', 'شروط الفعالية')}</summary><p className="mt-2 whitespace-pre-line text-slate-600">{L(e.terms.en || e.terms.ar || '', e.terms.ar || e.terms.en || '')}</p></details>}
            {e.status === 'DRAFT' ? null : e.status === 'CANCELLED' ? <p className="rounded-xl bg-rose-50 p-3 text-center font-semibold text-rose-800">{L('This event was cancelled.', 'الفعالية دي اتلغت.')}</p>
              : !e.open || !e.formSlug ? <p className="rounded-xl bg-amber-50 p-3 text-center font-semibold text-amber-900">{L('Booking is closed.', 'الحجز اتقفل.')}</p>
              : (e.seatsLeft === 0 && !e.waitingList) ? null
              : <a href={`/f/${e.formSlug}${src ? `?src=${encodeURIComponent(src.slice(0, 40))}` : ''}`} className="flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 px-6 text-lg font-semibold text-white">{e.seatsLeft === 0 ? L('Join the waiting list', 'ادخل قائمة الانتظار') : e.isPrivate ? L('We are coming', 'هنيجي') : L('Book now', 'احجز دلوقتي')}</a>}
            {e.status !== 'CANCELLED' && <a href={`/api/public/events/${e.slug}/ics`} className="flex min-h-11 items-center justify-center gap-1 text-sm text-indigo-700"><CalendarPlus className="h-4 w-4" /> {L('Add to my calendar', 'ضيفها للتقويم')}</a>}
            <PartnerLogos list={e.partners} />
            {e.photos.length > 0 && (
              <section><h2 className="mb-2 font-semibold text-slate-900">{L('From past times', 'من المرات اللي فاتت')}</h2>
                <div className="flex snap-x gap-2 overflow-x-auto pb-1">{e.photos.map((n) => <Photo key={n} src={`/api/public/events/${slug}/photo/${n}`} />)}</div>
              </section>
            )}
            {e.reviews.length > 0 && (
              <section className="space-y-2"><h2 className="font-semibold text-slate-900">{L('What families said', 'العيلات قالت إيه')}</h2>
                {e.reviews.map((r, i) => <blockquote key={i} className="rounded-2xl bg-slate-50 p-3 text-sm text-slate-700"><span dir="ltr">{'⭐'.repeat(r.rating)}</span><p>«{r.note}»</p><footer className="mt-1 text-xs text-slate-500">— {r.name}</footer></blockquote>)}
              </section>
            )}
            {e.faq.length > 0 && e.status !== 'CANCELLED' && (
              <section className="space-y-1.5"><h2 className="font-semibold text-slate-900">{L('Questions', 'أسئلة بتتسأل')}</h2>
                {e.faq.map((f, i) => <details key={i} className="rounded-xl border border-slate-200 p-3 text-sm"><summary className="cursor-pointer font-medium text-slate-800">{L(f.qEn || f.qAr, f.qAr || f.qEn)}</summary><p className="mt-2 whitespace-pre-line text-slate-600">{L(f.aEn || f.aAr, f.aAr || f.aEn)}</p></details>)}
              </section>
            )}
          </article>
        )}
        <p className="text-center text-xs text-slate-400">TechNova · <Link href="/policies" className="underline">{L('Policies', 'السياسات')}</Link></p>
      </div>
    </div>
  )
}

export default function EventPublicPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params)
  return <I18nProvider><View slug={slug} /></I18nProvider>
}
