'use client'

/**
 * 6-3 «المهم دلوقتي»: how a Spotlight shows — a strip (dashboard / website), «needed from you» cards (home pages), a
 * one-time popup; a MANDATORY one (parents / students, with a form) stays on top until the form is answered.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Thumb } from '@/components/ui/thumb'
import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

export type Spot = {
  id: string; titleEn: string; titleAr: string; textEn: string; textAr: string; emoji: string | null; imageUrl: string | null
  buttonEn: string | null; buttonAr: string | null; href: string | null; countdownTo: string | null; tone: string; hideMode: string; mandatory: boolean
}
type Placement = 'SITE_BAR' | 'DASH_BAR' | 'CARD' | 'POPUP'

export const TONE: Record<string, { bar: string; card: string; btn: string }> = {
  INDIGO: { bar: 'bg-indigo-600 text-white', card: 'border-indigo-200 bg-indigo-50', btn: 'bg-indigo-600 text-white' },
  AMBER: { bar: 'bg-amber-400 text-amber-950', card: 'border-amber-200 bg-amber-50', btn: 'bg-amber-500 text-white' },
  ROSE: { bar: 'bg-rose-600 text-white', card: 'border-rose-200 bg-rose-50', btn: 'bg-rose-600 text-white' },
  EMERALD: { bar: 'bg-emerald-600 text-white', card: 'border-emerald-200 bg-emerald-50', btn: 'bg-emerald-600 text-white' },
  SLATE: { bar: 'bg-slate-900 text-white', card: 'border-slate-200 bg-white', btn: 'bg-slate-900 text-white' },
}

function visitorId(): string | null {
  try {
    let v = localStorage.getItem('tn_vid')
    if (!v) { v = Math.random().toString(36).slice(2, 12) + Date.now().toString(36); localStorage.setItem('tn_vid', v) }
    return v
  } catch { return null }
}

function useSpots(placement: Placement, site = false) {
  const [v, setV] = useState<string | null>(null)
  useEffect(() => { if (site) setV(visitorId()) }, [site])
  return useQuery({
    queryKey: ['spotlight', placement, v],
    queryFn: () => fetchApi<Spot[]>(`/api/spotlight/feed?placement=${placement}${v ? `&v=${v}` : ''}`),
    enabled: !site || !!v, staleTime: 120_000, retry: false,
  })
}

function mark(id: string, what: 'CLICK' | 'CLOSE') {
  let v: string | null = null
  try { v = localStorage.getItem('tn_vid') } catch { /* ignore */ }
  fetch(`/api/spotlight/${id}/mark`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ what, v }), keepalive: true }).catch(() => {})
}

export function Countdown({ to }: { to: string }) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])
  const ms = Math.max(0, new Date(to).getTime() - now)
  const d = Math.floor(ms / 86_400_000), h = Math.floor((ms % 86_400_000) / 3_600_000), m = Math.floor((ms % 3_600_000) / 60_000), s = Math.floor((ms % 60_000) / 1000)
  const two = (n: number) => String(n).padStart(2, '0')
  return <span className="inline-flex items-center gap-1 rounded-full bg-black/10 px-2 py-0.5 text-xs tabular-nums">⏳ {d > 0 ? <span>{L(`${d} ${d === 1 ? 'day' : 'days'}`, `${arCount(d, AR_NOUN.day)}`)}</span> : null}<bdi dir="ltr">{two(h)}:{two(m)}:{two(s)}</bdi></span>
}

const txt = (s: Spot, k: 'title' | 'text' | 'button') => {
  const en = k === 'title' ? s.titleEn : k === 'text' ? s.textEn : s.buttonEn
  const ar = k === 'title' ? s.titleAr : k === 'text' ? s.textAr : s.buttonAr
  return L(en || ar || '', ar || en || '')
}

/** A strip at the top (dashboard or website). */
export function SpotlightBar({ placement = 'DASH_BAR' }: { placement?: 'DASH_BAR' | 'SITE_BAR' }) {
  const qc = useQueryClient()
  const { data } = useSpots(placement, placement === 'SITE_BAR')
  const [hidden, setHidden] = useState<string[]>([])
  const list = (data ?? []).filter((s) => !hidden.includes(s.id)).slice(0, 2)
  if (!list.length) return null
  return (
    <div className="mb-3 space-y-2">
      {list.map((s) => (
        <div key={s.id} className={`flex flex-wrap items-center gap-2 rounded-2xl px-3 py-2.5 text-sm shadow-sm motion-safe:animate-in motion-safe:fade-in-0 motion-safe:slide-in-from-top-2 ${TONE[s.tone]?.bar ?? TONE.INDIGO.bar}`} role="status">
          <span className="min-w-0 flex-1 basis-full sm:basis-0">{s.emoji && <span className="me-1.5 text-lg">{s.emoji}</span>}<b>{txt(s, 'title')}</b>{txt(s, 'title') && txt(s, 'text') ? ' — ' : ''}{txt(s, 'text')}</span>
          {s.countdownTo && <Countdown to={s.countdownTo} />}
          {s.href && txt(s, 'button') && <a href={s.href} onClick={() => mark(s.id, 'CLICK')} className="inline-flex min-h-9 items-center rounded-xl bg-white/90 px-3 font-semibold text-slate-900">{txt(s, 'button')}</a>}
          {s.hideMode === 'CLICK' && <button type="button" aria-label={L('Close', 'اقفل')} onClick={() => { mark(s.id, 'CLOSE'); setHidden((h) => [...h, s.id]); qc.invalidateQueries({ queryKey: ['spotlight', placement] }) }} className="rounded-full p-1 opacity-80 hover:opacity-100"><X className="h-4 w-4" /></button>}
        </div>
      ))}
    </div>
  )
}

/** «Needed from you» cards (parent / student / staff home). */
/** How many «needed from you» cards the person has (same query as SpotlightCards, shared cache). */
export function useSpotlightCardCount(): number {
  return useSpots('CARD').data?.length ?? 0
}

export function SpotlightCards() {
  const { data } = useSpots('CARD')
  const [hidden, setHidden] = useState<string[]>([])
  const list = (data ?? []).filter((s) => !hidden.includes(s.id))
  if (!list.length) return null
  return (
    <section className="space-y-2" aria-label={L('Needed from you', 'مطلوب منك')}>
      <p className="text-sm font-bold text-slate-700">{L('Needed from you', 'مطلوب منك')}</p>
      <div className="tn-stagger grid gap-2 sm:grid-cols-2">
        {list.map((s) => (
          <div key={s.id} className={`relative space-y-2 rounded-2xl border p-4 ${TONE[s.tone]?.card ?? TONE.INDIGO.card}`}>
            {s.hideMode === 'CLICK' && <button type="button" aria-label={L('Close', 'اقفل')} onClick={() => { mark(s.id, 'CLOSE'); setHidden((h) => [...h, s.id]) }} className="absolute end-2 top-2 rounded-full p-1 text-slate-400 hover:text-slate-700"><X className="h-4 w-4" /></button>}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {s.imageUrl && <Thumb src={s.imageUrl} size={420} alt="" className="h-28 w-full rounded-xl object-cover" />}
            <p className="pe-6 font-bold text-slate-900">{s.emoji ? `${s.emoji} ` : ''}{txt(s, 'title')}</p>
            {txt(s, 'text') && <p className="whitespace-pre-line text-sm text-slate-700">{txt(s, 'text')}</p>}
            <div className="flex flex-wrap items-center gap-2">
              {s.countdownTo && <Countdown to={s.countdownTo} />}
              {s.href && <a href={s.href} onClick={() => mark(s.id, 'CLICK')} className={`inline-flex min-h-11 items-center rounded-xl px-4 font-semibold active:scale-[0.98] ${TONE[s.tone]?.btn ?? TONE.INDIGO.btn}`}>{txt(s, 'button') || L('Open', 'افتح')}</a>}
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}

/** One popup at a time; a mandatory one cannot be closed until its form is answered. */
export function SpotlightPopup() {
  const { data } = useSpots('POPUP')
  const [closed, setClosed] = useState<string[]>([])
  // never on top of another window (group rules, agreements, an open sheet): wait until it closes
  const [otherOpen, setOtherOpen] = useState(true)
  useEffect(() => {
    const check = () => setOtherOpen(!!document.querySelector('[role="dialog"]:not([data-spotlight]), [data-slot="dialog-content"], [aria-modal="true"]:not([data-spotlight]), .fixed.inset-0:not([data-spotlight])'))
    check()
    const t = setInterval(check, 1000)
    return () => clearInterval(t)
  }, [])
  const s = (data ?? []).find((x) => !closed.includes(x.id))
  if (!s || otherOpen) return null
  // the form page itself must stay reachable
  if (typeof window !== 'undefined' && s.href && window.location.pathname === s.href) return null
  return (
    <div data-spotlight="" data-turn="3" className="fixed inset-0 z-[140] flex items-end justify-center bg-slate-900/50 p-0 sm:items-center sm:p-4 motion-safe:animate-in motion-safe:fade-in-0" role="dialog" aria-modal="true">
      <div className="w-full max-w-md space-y-3 rounded-t-3xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-2xl motion-safe:animate-in motion-safe:slide-in-from-bottom-6 sm:rounded-3xl">
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {s.imageUrl && <Thumb src={s.imageUrl} size={420} alt="" className="h-36 w-full rounded-2xl object-cover" />}
        <p className="text-lg font-bold text-slate-900">{s.emoji ? `${s.emoji} ` : ''}{txt(s, 'title')}</p>
        {txt(s, 'text') && <p className="whitespace-pre-line text-slate-700">{txt(s, 'text')}</p>}
        {s.countdownTo && <Countdown to={s.countdownTo} />}
        {s.mandatory && <p className="rounded-xl bg-amber-50 p-2 text-xs text-amber-900">{L('Needed before you continue.', 'مطلوب قبل ما تكمّل.')}</p>}
        <div className="flex gap-2">
          {s.href && <a href={s.href} onClick={() => mark(s.id, 'CLICK')} className={`inline-flex min-h-12 flex-1 items-center justify-center rounded-xl font-semibold ${TONE[s.tone]?.btn ?? TONE.INDIGO.btn}`}>{txt(s, 'button') || L('Open', 'افتح')}</a>}
          {!s.mandatory && <button type="button" onClick={() => { mark(s.id, 'CLOSE'); setClosed((c) => [...c, s.id]) }} className="min-h-12 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700">{L('Later', 'بعدين')}</button>}
        </div>
      </div>
    </div>
  )
}
