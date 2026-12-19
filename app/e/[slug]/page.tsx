'use client'

/**
 * Events (owner 18/12, S1292): the public page of an event — /e/<slug>. What, when, where, ages, price, seats left,
 * terms; the «Book» button opens the event's booking form (forms system: family account by mobile, children, consent).
 * Light colours always, Arabic and English.
 */
import { use, useEffect } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, MapPin, Users } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { GROUP_TEXT, KIND_ICON, KIND_TEXT, dayText, money } from '@/components/events/labels'

interface Pub {
  slug: string; kind: string; status: string; title: { en: string; ar: string }; description: { en: string | null; ar: string | null }
  days: { date: string; start: string; end: string }[]; place: { kind: string; name: string | null; address: string | null }
  age: { from: number | null; to: number | null }; seatsLeft: number | null; waitingList: boolean
  prices: { who: string; group: string; label: { en: string | null; ar: string | null }; amount: number }[]
  terms: { en: string | null; ar: string | null }; open: boolean; formSlug: string | null; inviter?: string | null
}

function View({ slug }: { slug: string }) {
  useI18n()
  const q = new URLSearchParams(typeof window === 'undefined' ? '' : window.location.search)
  const preview = q.get('preview') === '1'
  const gp = /^[A-Z2-9]{8}$/.test(q.get('gp') ?? '') ? q.get('gp')! : null
  // where the visitor came from goes on with him to the booking form
  const src = gp ? `GP:${gp}` : q.get('src')
  const { data: e, isLoading, error } = useQuery({ queryKey: ['public-event', slug, preview, gp], queryFn: () => fetchApi<Pub>(`/api/public/events/${slug}${preview ? '?preview=1' : gp ? `?gp=${gp}` : ''}`), retry: false, staleTime: 60_000 })
  useEffect(() => { if (e) document.title = `${L(e.title.en, e.title.ar)} · TechNova` }, [e])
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
            <h1 className="text-2xl font-bold text-slate-900">{L(e.title.en, e.title.ar)}</h1>
            {(e.description.ar || e.description.en) && <p className="whitespace-pre-line text-slate-700">{L(e.description.en || e.description.ar || '', e.description.ar || e.description.en || '')}</p>}
            <ul className="space-y-1 text-sm text-slate-700">
              {e.days.map((d) => <li key={d.date}>📅 {dayText(d.date)} · {d.start}–{d.end}</li>)}
              <li className="flex items-center gap-1"><MapPin className="h-4 w-4" /> {e.place.kind === 'ONLINE' ? L('Online (the link reaches you after booking)', 'أونلاين (اللينك بيوصلكم بعد الحجز)') : [e.place.name, e.place.address].filter(Boolean).join(' — ')}</li>
              {(e.age.from || e.age.to) && <li className="flex items-center gap-1"><Users className="h-4 w-4" /> {L(`Ages ${e.age.from ?? '…'}–${e.age.to ?? '…'}`, `من سن ${e.age.from ?? '…'} لـ ${e.age.to ?? '…'}`)}</li>}
            </ul>
            <div className="rounded-2xl bg-slate-50 p-3 text-sm">
              {!e.prices.length ? <b>{L('Free', 'مجانًا')}</b> : e.prices.map((p, i) => (
                <p key={i}>{p.who === 'ADULT' ? L('Adult', 'كبير') : L('Child', 'طفل')}{p.group !== 'ANY' ? ` (${GROUP_TEXT()[p.group]})` : ''}: <b>{p.amount ? money(p.amount) : L('Free', 'مجانًا')}</b></p>
              ))}
            </div>
            {e.seatsLeft !== null && <p className="text-sm text-slate-600">{e.seatsLeft > 0 ? L(`${e.seatsLeft} seats left`, `فاضل ${e.seatsLeft} مكان`) : e.waitingList ? L('Full — the waiting list is open', 'كاملة — قائمة الانتظار مفتوحة') : L('Full', 'كاملة')}</p>}
            {(e.terms.ar || e.terms.en) && <details id="terms" className="rounded-xl border border-slate-200 p-3 text-sm"><summary className="cursor-pointer font-medium">{L('Event terms', 'شروط الفعالية')}</summary><p className="mt-2 whitespace-pre-line text-slate-600">{L(e.terms.en || e.terms.ar || '', e.terms.ar || e.terms.en || '')}</p></details>}
            {e.status === 'DRAFT' ? null : e.status === 'CANCELLED' ? <p className="rounded-xl bg-rose-50 p-3 text-center font-semibold text-rose-800">{L('This event was cancelled.', 'الفعالية دي اتلغت.')}</p>
              : !e.open || !e.formSlug ? <p className="rounded-xl bg-amber-50 p-3 text-center font-semibold text-amber-900">{L('Booking is closed.', 'الحجز اتقفل.')}</p>
              : (e.seatsLeft === 0 && !e.waitingList) ? null
              : <a href={`/f/${e.formSlug}${src ? `?src=${encodeURIComponent(src.slice(0, 40))}` : ''}`} className="flex min-h-12 items-center justify-center rounded-xl bg-indigo-600 px-6 text-lg font-semibold text-white">{e.seatsLeft === 0 ? L('Join the waiting list', 'ادخل قائمة الانتظار') : L('Book now', 'احجز دلوقتي')}</a>}
            {e.status !== 'CANCELLED' && <a href={`/api/public/events/${e.slug}/ics`} className="flex items-center justify-center gap-1 text-sm text-indigo-700"><CalendarPlus className="h-4 w-4" /> {L('Add to my calendar', 'ضيفها للتقويم')}</a>}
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
