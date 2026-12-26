'use client'

/** Item 8-أ — the projector (S177 / S231): opened from a long secret link, no sign-in on the classroom computer.
 *  Shows the class code + QR until the instructor moves on, then the instructor's step, big. */
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import QRCode from 'qrcode'
import { L, useI18n } from '@/lib/i18n/client'
import { LiveStep } from '@/components/live/LiveStep'
import type { Block } from '@/components/curriculum/BlockView'
import { POLL_MS } from '@/lib/live/rules'
import { Eye } from 'lucide-react'

type Screen = { step: number; locked: boolean; version: number; ended: boolean; code: string; joined: number; plan?: { parts: { title: string; icon: string; state: string }[]; teams: { number: number; done: number; of: number; finished: boolean }[] } | null }

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url, { cache: 'no-store' })
  const j = await r.json()
  if (!r.ok || j.success === false) throw new Error(j?.error?.message ?? 'Error')
  return j.data as T
}

export default function LiveScreen() {
  useI18n()
  const { token } = useParams<{ token: string }>()
  const [s, setS] = useState<Screen | null>(null)
  const [lesson, setLesson] = useState<{ title: string; number: number; steps: Block[] } | null>(null)
  const [qr, setQr] = useState('')
  const [err, setErr] = useState('')
  const [showCode, setShowCode] = useState(true)
  const [offline, setOffline] = useState(false)

  useEffect(() => {
    let stop = false
    const t = token ? encodeURIComponent(token) : ''
    // S181: a lost connection never stops the screen — it keeps trying and carries on by itself
    const net = (e: Error) => e instanceof TypeError || /fetch|network/i.test(e.message)
    let haveLesson = false
    const load = () => get<{ title: string; number: number; steps: Block[] }>(`/api/live/content?t=${t}&k=screen`).then((c) => { if (!stop) { haveLesson = true; setLesson(c) } }).catch((e) => (net(e) ? setOffline(true) : setErr(e.message)))
    load()
    const tick = () => get<Screen>(`/api/live/screen?d=${t}`).then((x) => { if (stop) return; setOffline(false); setErr(''); if (!haveLesson) load(); setS((old) => { if (old && x.step !== old.step) setShowCode(false); return x }) }).catch((e) => (net(e) ? setOffline(true) : setErr(e.message)))
    tick()
    const i = setInterval(tick, POLL_MS)
    return () => { stop = true; clearInterval(i) }
  }, [token])

  useEffect(() => {
    if (!s?.code) return
    QRCode.toDataURL(`${window.location.origin}/live?c=${s.code}`, { margin: 1, width: 360 }).then(setQr).catch(() => undefined)
  }, [s?.code])

  if (err) return <div className="flex min-h-screen items-center justify-center bg-white p-8 text-xl text-rose-600">{err}</div>
  if (!s || !lesson) return <div className="flex min-h-screen items-center justify-center bg-white text-lg text-amber-700">{offline ? L('Connection lost — trying again…', 'الاتصال فصل — بنحاول تاني…') : ''}</div>
  if (s.ended) return <div className="flex min-h-screen items-center justify-center bg-white text-3xl font-bold text-slate-800">{L('The live lesson ended', 'الحصة المباشرة خلصت')}</div>
  const step = lesson.steps[Math.min(s.step, lesson.steps.length - 1)]
  return (
    <div className="keep-light min-h-screen bg-white p-6">
      <div className="mb-4 flex items-center justify-between gap-4 text-slate-600">
        <span className="text-lg font-semibold">{lesson.number}. {lesson.title}</span>
        <button type="button" onClick={() => setShowCode(!showCode)} className="rounded-xl bg-slate-100 px-4 py-2 text-lg">{L('Code', 'الكود')}: <b className="tracking-widest text-slate-900">{s.code}</b> · {s.joined} {L('in', 'دخلوا')}</button>
      </div>
      {s.locked && <div className="mb-4 flex items-center justify-center gap-3 rounded-2xl bg-indigo-700 p-4 text-2xl font-bold text-white"><Eye className="h-8 w-8" />{L('Eyes on me 👀', 'كله يبص عليّا 👀')}</div>}
      {!!s.plan?.parts.length && <div className="mx-auto mb-4 flex max-w-5xl flex-wrap justify-center gap-2 text-lg">{s.plan.parts.map((p, i) => <span key={i} className={`rounded-full px-4 py-1 ${p.state === 'NOW' ? 'bg-indigo-600 font-bold text-white' : p.state === 'DONE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500'}`}>{p.icon} {p.title}</span>)}</div>}
      {!!s.plan?.teams.length && <div className="mx-auto mb-4 grid max-w-5xl grid-cols-2 gap-3 md:grid-cols-4">{s.plan.teams.map((t) => <div key={t.number} className={`rounded-2xl p-3 text-center text-2xl font-bold ${t.finished ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-800'}`}>{L('Team', 'فريق')} {t.number}<span className="block text-lg">{t.finished ? '🎉' : '●'.repeat(t.done) + '○'.repeat(Math.max(0, t.of - t.done))}</span></div>)}</div>}
      {showCode ? (
        <div className="flex flex-col items-center gap-4 py-8">
          <p className="text-3xl font-bold text-slate-900">{L('Join from your device', 'ادخل من جهازك')}</p>
          {qr && <img src={qr} alt="QR" className="h-72 w-72" />}
          <p className="text-2xl text-slate-700">{L('or open', 'أو افتح')} <b>{typeof window !== 'undefined' ? window.location.host : ''}/live</b> {L('and type', 'واكتب')}</p>
          <p className="text-7xl font-black tracking-[0.3em] text-indigo-700">{s.code}</p>
        </div>
      ) : step ? <div className="mx-auto max-w-5xl text-xl"><LiveStep block={step} big /></div> : null}
      {offline && <p className="fixed bottom-3 start-3 rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-800">{L('Connection lost — trying again…', 'الاتصال فصل — بنحاول تاني…')}</p>}
      {!!lesson.steps.length && <p className="mt-4 text-center text-sm text-slate-400">{s.step + 1} / {lesson.steps.length}</p>}
    </div>
  )
}
