'use client'

/** S1331: the gift on the guest's passport — the video (protected / file / YouTube), how much was watched, and the two questions after it. */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Gift, Play } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { ProtectedPlayer } from '@/components/videos/ProtectedPlayer'
import type { PassportPage } from '@/lib/events/guest-passport'

type Ready = Extract<PassportPage, { state: 'READY' }>
export type PartGift = Extract<NonNullable<Ready['gift']>, { kind: 'PART' }>
const tx = (v: { en: string; ar: string }) => L(v.en || v.ar, v.ar || v.en)
const device = () => {
  try {
    let d = localStorage.getItem('tn_video_device')
    if (!d) { d = crypto.getRandomValues(new Uint32Array(3)).join('-'); localStorage.setItem('tn_video_device', d) }
    return d
  } catch { return 'phone' }
}

export function GiftCard({ gift, api, onDone, say }: { gift: PartGift; api: string; onDone: () => void; say: (e: unknown) => void }) {
  const [pct, setPct] = useState(gift.pct)
  const [done, setDone] = useState(gift.done)
  const [plain, setPlain] = useState<{ kind: 'FILE' | 'EMBED'; url: string } | null>(null)
  const [busy, setBusy] = useState(false)
  const seen = useRef(new Set<number>())
  const said = useRef(gift.pct)

  const tell = useCallback(async (claimed: number) => {
    try {
      const r = await fetchApi<{ pct: number; done: boolean }>(api, { method: 'POST', body: JSON.stringify({ action: 'progress', pct: Math.min(100, Math.round(claimed)) }) })
      setPct((x) => Math.max(x, r.pct))
      if (r.done) { setDone(true); onDone() }
      return r
    } catch { return null /* the next report carries it */ }
  }, [api, onDone])

  // the seconds really played (a jump to the end counts nothing)
  const [video, setVideo] = useState<HTMLVideoElement | null>(null)
  useEffect(() => {
    if (!video || done) return
    const now = () => (Number.isFinite(video.duration) && video.duration > 0 ? (seen.current.size / Math.max(1, Math.floor(video.duration))) * 100 : 0)
    const tick = () => { if (video.paused || video.seeking) return; seen.current.add(Math.floor(video.currentTime)); setPct((x) => Math.max(x, Math.min(99, Math.floor(now())))) }
    const report = () => { const p = now(); if (p > said.current) { said.current = p; void tell(p) } }
    video.addEventListener('timeupdate', tick); video.addEventListener('pause', report); video.addEventListener('ended', report)
    const t = setInterval(report, 10_000)
    return () => { video.removeEventListener('timeupdate', tick); video.removeEventListener('pause', report); video.removeEventListener('ended', report); clearInterval(t) }
  }, [video, tell, done])

  const play = async () => {
    setBusy(true)
    try {
      const r = await fetchApi<{ kind: 'FILE' | 'EMBED'; url: string }>(api, { method: 'POST', body: JSON.stringify({ action: 'play', device: device() }) })
      setPlain({ kind: r.kind, url: r.url })
    } catch (e) { say(e) } finally { setBusy(false) }
  }
  const finishedEmbed = async () => {
    setBusy(true)
    const r = await tell(100)
    setBusy(false)
    if (r && !r.done) say(new Error('Watch the video to its end first, then press again · اتفرجوا على الفيديو للآخر الأول، وبعدين دوسوا تاني'))
  }

  return (
    <section id="gift" className="space-y-3 rounded-3xl bg-white p-4 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-amber-100 text-amber-700"><Gift className="h-6 w-6" /></span>
        <div className="min-w-0">
          <h2 className="text-lg font-bold text-slate-900">{L('Your gift: a piece of a real lesson', 'هديتك: جزء من حصة حقيقية')}</h2>
          <p className="text-sm text-slate-600">{tx(gift.title)}{gift.level && <span className="block text-xs text-slate-500">{gift.level}</span>}</p>
        </div>
      </div>
      {gift.playsLeft <= 0 && !video && !plain ? (
        <p className="rounded-xl bg-slate-50 p-3 text-center text-sm text-slate-600">{L('The gift was opened as many times as allowed.', 'الهدية اتفتحت أكبر عدد مسموح.')}</p>
      ) : gift.protectedVideo ? <ProtectedPlayer blockId="gift" api={api} onVideo={setVideo} />
        : !plain ? (
          <button type="button" disabled={busy} onClick={() => void play()} className="flex aspect-video w-full flex-col items-center justify-center gap-2 rounded-2xl bg-gradient-to-br from-indigo-600 to-cyan-600 font-bold text-white disabled:opacity-60">
            <Play className="h-12 w-12" />{L('Play the gift', 'شغّل الهدية')}
          </button>
        ) : plain.kind === 'FILE'
          ? <video ref={setVideo} src={plain.url} controls autoPlay playsInline controlsList="nodownload" className="aspect-video w-full rounded-2xl bg-black" />
          : <iframe src={plain.url} title={tx(gift.title)} referrerPolicy="strict-origin-when-cross-origin" allow="autoplay; encrypted-media; fullscreen" allowFullScreen className="aspect-video w-full rounded-2xl bg-black" />}
      <div className="h-2.5 overflow-hidden rounded-full bg-slate-100" role="progressbar" aria-label={L('Watched', 'اتفرجت على')} aria-valuenow={done ? 100 : pct} aria-valuemin={0} aria-valuemax={100}>
        <div className={`h-full rounded-full transition-all ${done ? 'bg-emerald-500' : 'bg-amber-400'}`} style={{ width: `${done ? 100 : pct}%` }} />
      </div>
      <p className="text-center text-sm font-semibold text-slate-700">{done ? L('Finished! Well done 🎉', 'خلّصتها! برافو 🎉') : L(`Watched ${pct}%`, `اتفرجت على ${pct}%`)}</p>
      {plain?.kind === 'EMBED' && !done && <button type="button" disabled={busy} onClick={() => void finishedEmbed()} className="min-h-11 w-full rounded-xl border border-emerald-300 bg-emerald-50 font-semibold text-emerald-800">{L('I finished the video', 'خلّصت الفيديو')}</button>}
      {(done || pct >= 50) && gift.questions.map((q) => <Question key={q.id} q={q} api={api} was={gift.answers[q.id]} say={say} />)}
    </section>
  )
}

function Question({ q, api, was, say }: { q: PartGift['questions'][number]; api: string; was?: boolean; say: (e: unknown) => void }) {
  const [r, setR] = useState<{ correct: boolean; explain?: { en: string; ar: string } } | null>(was === undefined ? null : { correct: was })
  const [busy, setBusy] = useState(false)
  const send = async (answer: string | boolean) => {
    setBusy(true)
    try { setR(await fetchApi(api, { method: 'POST', body: JSON.stringify({ action: 'answer', item: q.id, answer }) })) } catch (e) { say(e) } finally { setBusy(false) }
  }
  const choices: { v: string | boolean; t: string }[] = q.qtype === 'TF'
    ? [{ v: true, t: L('True', 'صح') }, { v: false, t: L('False', 'غلط') }]
    : q.options.map((o) => ({ v: o.id, t: L(o.textEn || o.textAr, o.textAr || o.textEn) }))
  return (
    <div className="space-y-2 rounded-2xl bg-indigo-50 p-3">
      <p className="font-semibold text-slate-900">🤔 {L(q.textEn || q.textAr, q.textAr || q.textEn)}</p>
      {r ? (
        <p role="status" className={`rounded-xl p-2.5 text-sm font-semibold ${r.correct ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'}`}>
          {r.correct ? L('Right! 👏', 'صح! 👏') : L('Good try. You will learn it with us.', 'محاولة حلوة. هتتعلمها معانا.')}
          {r.explain && (r.explain.ar || r.explain.en) && <span className="block font-normal">{tx(r.explain)}</span>}
        </p>
      ) : (
        <div className="grid gap-2 sm:grid-cols-2">
          {choices.map((c) => <button key={String(c.v)} type="button" disabled={busy} onClick={() => void send(c.v)} className="min-h-11 rounded-xl border border-indigo-200 bg-white px-3 text-sm font-semibold text-slate-800 active:scale-[0.98]">{c.t}</button>)}
        </div>
      )}
    </div>
  )
}
