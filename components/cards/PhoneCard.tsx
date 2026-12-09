'use client'

/**
 * 9/12 the phone ID card (S623–S634). Not the printed card shrunk: one big QR the door scanner reads at once, the child's
 * photo + Arabic name big, level + number on one line, today's session / «came in at», stamps, valid until.
 * «Live» against screenshots (S628): a clock with seconds + a light moving over the band. Full screen viewer: white,
 * the screen kept awake (Wake Lock when the phone allows it), swipe between the children (S625), «the card is lost»
 * and «send a photo» for the family (S631 / S632). Each card shown is also kept on the phone (localStorage `tn_cards`)
 * so the offline page can show it without the internet (S630); the sign-in page clears it.
 */

import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import QRCode from 'qrcode'
import { Camera, Clock, Star, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import type { IdCardData } from './IdCard'

export interface PhoneCardData extends IdCardData {
  phone?: { level: string | null; today: { time: string; group: string } | null; checkedIn: string | null; stamps: number; photoPending: boolean }
}

const dmy = (iso: string) => { const d = new Date(iso); return `${d.getUTCDate()}/${d.getUTCMonth() + 1}/${d.getUTCFullYear()}` }
const initials = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('')
const hm12 = (t: string) => { const [h, m] = t.split(':').map(Number); return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? L('am', 'ص') : L('pm', 'م')}` }
export const CARDS_KEY = 'tn_cards'

function useQr(text: string) {
  const [qr, setQr] = useState<string | null>(null)
  useEffect(() => { QRCode.toDataURL(text, { margin: 1, width: 480, errorCorrectionLevel: 'M' }).then(setQr).catch(() => setQr(null)) }, [text])
  return qr
}

/** Keep the card on the phone for the offline page (S630). */
function keep(c: PhoneCardData, qr: string) {
  try {
    const all = JSON.parse(localStorage.getItem(CARDS_KEY) || '{"cards":[]}') as { cards: (PhoneCardData & { qr: string; savedAt: string })[] }
    const rest = all.cards.filter((x) => x.id !== c.id).slice(0, 7)
    localStorage.setItem(CARDS_KEY, JSON.stringify({ cards: [{ ...c, qr, savedAt: new Date().toISOString() }, ...rest] }))
  } catch { /* full / private mode */ }
}

function Clock2() {
  const [t, setT] = useState('')
  useEffect(() => {
    const f = () => setT(new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }).format(new Date()))
    f(); const i = setInterval(f, 1000); return () => clearInterval(i)
  }, [])
  return <span className="font-mono text-lg font-semibold tabular-nums text-slate-900" data-testid="card-clock">{t}</span>
}

/** One phone card. `qr` given = already made (offline page); otherwise made from the code. */
export function PhoneCard({ c, origin, qr: given, live = true }: { c: PhoneCardData; origin: string; qr?: string; live?: boolean }) {
  const made = useQr(`${origin}/card/${encodeURIComponent(c.code)}`)
  const qr = given ?? made
  useEffect(() => { if (!given && made) keep(c, made) }, [c, given, made])
  const p = c.phone
  const name = c.nameAr || c.nameEn
  return (
    <div className="keep-light overflow-hidden rounded-3xl border border-slate-200 bg-white text-slate-900 shadow-sm" data-testid="phone-card">
      <div className="relative flex items-center justify-between overflow-hidden px-4 py-2.5 text-white" style={{ background: c.color }}>
        <span className="text-sm font-bold">TechNova</span>
        <span className="text-xs font-semibold">{c.track ?? (c.kind === 'STUDENT' ? L('Student', 'طالب') : c.role)}</span>
        {live && <span aria-hidden className="tn-card-shine pointer-events-none absolute inset-y-0 w-1/3" />}
      </div>
      <div className="flex flex-col items-center px-4 pb-4 pt-3 text-center">
        <div className="flex h-20 w-20 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-2xl font-bold text-slate-400" style={{ border: `3px solid ${c.color}` }}>
          {c.photo ? <img src={c.photo} alt="" className="h-full w-full object-cover" /> : initials(c.nameEn)}
        </div>
        <div className="mt-2 text-xl font-bold leading-tight" dir="auto">{name}</div>
        {c.nameAr && <div className="text-xs text-slate-500">{c.nameEn}</div>}
        <div className="mt-0.5 text-sm text-slate-600">{[p?.level, c.number].filter(Boolean).join(' · ')}</div>
        {(p?.today || p?.checkedIn || (p?.stamps ?? 0) > 0) && (
          <div className="mt-2 flex flex-wrap justify-center gap-1.5 text-xs">
            {p?.checkedIn ? <span className="rounded-full bg-emerald-50 px-2.5 py-1 font-semibold text-emerald-700" data-testid="card-checked-in">{L('Attended today ✓', 'حضر النهارده ✓')}</span>
              : p?.today ? <span className="rounded-full bg-sky-50 px-2.5 py-1 font-semibold text-sky-700" data-testid="card-today">{L(`Session today ${hm12(p.today.time)}`, `حصة النهارده ${hm12(p.today.time)}`)}</span> : null}
            {(p?.stamps ?? 0) > 0 && <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 px-2.5 py-1 font-semibold text-amber-700"><Star className="h-3 w-3" aria-hidden />{L(`${p!.stamps} stamps`, `${p!.stamps} ختم`)}</span>}
          </div>
        )}
        <div className="mt-3 aspect-square w-full max-w-[15rem] rounded-2xl border border-slate-100 bg-white p-2">
          {qr ? <img src={qr} alt={L('Card QR code', 'كود الكارنيه')} className="h-full w-full [image-rendering:pixelated]" /> : <div className="h-full w-full animate-pulse rounded-xl bg-slate-100" />}
        </div>
        {live && <div className="mt-2 flex items-center gap-1.5"><Clock className="h-4 w-4 text-slate-400" aria-hidden /><Clock2 /></div>}
        {new Date(c.validUntil).getTime() < Date.now()
          ? <span className="mt-2 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700" data-testid="card-expired">{L(`Expired ${dmy(c.validUntil)} — ask the branch for a new card`, `انتهى ${dmy(c.validUntil)} — اطلب كارنيه جديد من الفرع`)}</span>
          : <span className="mt-2 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">{L(`Valid until ${dmy(c.validUntil)}`, `صالح لحد ${dmy(c.validUntil)}`)}</span>}
      </div>
    </div>
  )
}

type Kid = { id: string; firstName: string; canAct: boolean }

function useCard(studentId: string | null) {
  return useQuery({
    queryKey: ['portal-id-card', studentId ?? 'me'],
    queryFn: () => fetchApi<PhoneCardData | null>(`/api/cards/portal${studentId ? `?studentId=${studentId}` : ''}`),
    staleTime: 60_000,
  })
}

/** Resize to ≤ 600 px JPEG before sending (the server takes ≤ 400 KB). */
async function shrink(file: File): Promise<Blob> {
  const img = await createImageBitmap(file)
  const k = Math.min(1, 600 / Math.max(img.width, img.height))
  const cv = document.createElement('canvas')
  cv.width = Math.round(img.width * k); cv.height = Math.round(img.height * k)
  cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height)
  return new Promise((res, rej) => cv.toBlob((b) => (b ? res(b) : rej(new Error('photo'))), 'image/jpeg', 0.82))
}

function FamilyActions({ c, kid }: { c: PhoneCardData; kid: Kid }) {
  const qc = useQueryClient()
  const [busy, setBusy] = useState(false)
  const [ask, setAsk] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const done = () => { qc.invalidateQueries({ queryKey: ['portal-id-card', kid.id] }); qc.invalidateQueries({ queryKey: ['parent-home'] }) }
  const lost = async () => {
    setBusy(true)
    try { await fetchApi('/api/cards/portal/lost', { method: 'POST', body: JSON.stringify({ studentId: kid.id }) }); notify.success(L('The old card stopped. The branch will print a new one.', 'الكارنيه القديم وقف. الفرع هيطبع واحد جديد.')); setAsk(false); done() }
    catch (e) { notify.error(e instanceof Error ? e.message : L('Could not send', 'ماتبعتش')) } finally { setBusy(false) }
  }
  const photo = async (f: File | undefined) => {
    if (!f) return
    setBusy(true)
    try {
      const body = await shrink(f)
      const r = await fetch(`/api/cards/portal/photo?studentId=${kid.id}`, { method: 'POST', body, headers: { 'Content-Type': 'image/jpeg' } })
      const j = await r.json().catch(() => null)
      if (!r.ok) throw new Error(j?.error?.message || j?.message || 'photo')
      notify.success(L('Sent. The branch checks it before printing.', 'اتبعتت. الفرع هيراجعها قبل الطباعة.')); done()
    } catch (e) { notify.error(e instanceof Error && e.message !== 'photo' ? e.message : L('Could not send the photo', 'الصورة ماتبعتتش')) } finally { setBusy(false); if (file.current) file.current.value = '' }
  }
  if (!kid.canAct) return null
  return (
    <div className="mt-3 space-y-2">
      {c.phone?.photoPending ? <p className="text-center text-xs text-slate-500" data-testid="card-photo-pending">{L('Your photo is waiting for the branch.', 'الصورة مستنية موافقة الفرع.')}</p>
        : !c.photo && (
          <>
            <input ref={file} type="file" accept="image/*" className="hidden" onChange={(e) => photo(e.target.files?.[0])} />
            <button type="button" disabled={busy} onClick={() => file.current?.click()} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white text-sm font-semibold text-slate-700" data-testid="card-send-photo">
              <Camera className="h-4 w-4" aria-hidden />{L(`Send a photo of ${kid.firstName}`, `ارفع صورة ${kid.firstName}`)}
            </button>
          </>
        )}
      {ask ? (
        <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-900">
          <p>{L('The old card stops at once (nobody can use it). The branch prints a new one.', 'الكارنيه القديم هيقف على طول (محدش يقدر يستعمله). الفرع هيطبع واحد جديد.')}</p>
          <div className="mt-2 flex gap-2">
            <button type="button" disabled={busy} onClick={lost} className="min-h-10 flex-1 rounded-lg bg-rose-600 font-semibold text-white" data-testid="card-lost-confirm">{L('Yes, it is lost', 'أيوه، ضاع')}</button>
            <button type="button" onClick={() => setAsk(false)} className="min-h-10 flex-1 rounded-lg border border-rose-200 bg-white">{L('Cancel', 'إلغاء')}</button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => setAsk(true)} className="min-h-11 w-full rounded-xl border border-slate-200 bg-white text-sm text-slate-600" data-testid="card-lost">{L('Card lost? Tell the branch', 'الكارنيه ضاع؟ بلّغ الفرع')}</button>
      )}
    </div>
  )
}

function Slide({ kid, origin, family }: { kid: Kid | null; origin: string; family: boolean }) {
  const { data, isLoading } = useCard(kid?.id ?? null)
  if (isLoading) return <div className="h-[30rem] w-full animate-pulse rounded-3xl bg-slate-100" />
  if (!data) return <p className="py-16 text-center text-sm text-slate-500">{L('No working card for this child now (not in a group, or the branch switched the phone card off).', 'مفيش كارنيه شغال للطفل ده دلوقتي (مش في جروب، أو الفرع قافل كارنيه الموبايل).')}</p>
  return (
    <div>
      <PhoneCard c={data} origin={origin} />
      {family && kid && <FamilyActions c={data} kid={kid} />}
    </div>
  )
}

/** Full screen, white, screen kept awake; swipe between the children. kids = null → the signed-in student's own card. */
export function PhoneCardViewer({ kids, start, onClose }: { kids: Kid[] | null; start?: string; onClose: () => void }) {
  const list: (Kid | null)[] = kids?.length ? kids : [null]
  const [i, setI] = useState(Math.max(0, kids?.findIndex((k) => k.id === start) ?? 0))
  const strip = useRef<HTMLDivElement>(null)
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const close = useRef(onClose)
  close.current = onClose
  useEffect(() => {
    let lock: { release: () => Promise<void> } | null = null
    const nav = navigator as Navigator & { wakeLock?: { request: (t: 'screen') => Promise<{ release: () => Promise<void> }> } }
    const take = () => { if (document.visibilityState === 'visible') nav.wakeLock?.request('screen').then((l) => { lock = l }).catch(() => {}) }
    take()
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') close.current() }
    window.addEventListener('keydown', esc)
    document.addEventListener('visibilitychange', take)
    return () => { lock?.release().catch(() => {}); window.removeEventListener('keydown', esc); document.removeEventListener('visibilitychange', take) }
  }, [])
  useEffect(() => { strip.current?.children[i]?.scrollIntoView({ inline: 'center', block: 'nearest' }) }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const onScroll = () => {
    const el = strip.current
    if (!el) return
    const n = Math.round(Math.abs(el.scrollLeft) / el.clientWidth)
    if (n !== i) setI(n)
  }
  if (typeof document === 'undefined') return null
  return createPortal(
    <div className="keep-light fixed inset-0 z-[95] flex flex-col bg-white" role="dialog" aria-modal="true" aria-label={L('ID card', 'الكارنيه')}>
      <div className="flex items-center justify-between px-3 pt-3">
        <button type="button" onClick={onClose} className="inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200" aria-label={L('Close', 'اقفل')}><X className="h-5 w-5" /></button>
        <span className="font-semibold text-slate-900">{L('ID card', 'الكارنيه')}</span>
        <span className="w-11 text-center text-xs text-slate-500">{list.length > 1 ? `${i + 1}/${list.length}` : ''}</span>
      </div>
      <div ref={strip} onScroll={onScroll} className="flex flex-1 snap-x snap-mandatory overflow-x-auto overscroll-contain [scrollbar-width:none]" data-testid="card-strip">
        {list.map((k, n) => (
          <div key={k?.id ?? 'me'} className="flex w-full shrink-0 snap-center justify-center overflow-y-auto px-4 py-3">
            <div className="w-full max-w-sm">{Math.abs(n - i) <= 1 ? <Slide kid={k} origin={origin} family={!!kids} /> : null}</div>
          </div>
        ))}
      </div>
      <p className="pb-4 text-center text-xs text-slate-500">
        {list.length > 1 ? L('Swipe for the other children · ', 'اسحب لباقي الولاد · ') : ''}{L('Screen stays on while it is open', 'الشاشة مش هتقفل وهو مفتوح')}
      </p>
    </div>, document.body)
}
