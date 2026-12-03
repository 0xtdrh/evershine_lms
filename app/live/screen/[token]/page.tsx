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

type Screen = { step: number; locked: boolean; version: number; ended: boolean; code: string; joined: number }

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

  useEffect(() => {
    let stop = false
    const t = token ? encodeURIComponent(token) : ''
    get<{ title: string; number: number; steps: Block[] }>(`/api/live/content?t=${t}&k=screen`).then((c) => !stop && setLesson(c)).catch((e) => setErr(e.message))
    const tick = () => get<Screen>(`/api/live/screen?d=${t}`).then((x) => { if (stop) return; setS((old) => { if (old && x.step !== old.step) setShowCode(false); return x }) }).catch((e) => setErr(e.message))
    tick()
    const i = setInterval(tick, POLL_MS)
    return () => { stop = true; clearInterval(i) }
  }, [token])

  useEffect(() => {
    if (!s?.code) return
    QRCode.toDataURL(`${window.location.origin}/live?c=${s.code}`, { margin: 1, width: 360 }).then(setQr).catch(() => undefined)
  }, [s?.code])

  if (err) return <div className="flex min-h-screen items-center justify-center bg-white p-8 text-xl text-rose-600">{err}</div>
  if (!s || !lesson) return <div className="min-h-screen bg-white" />
  if (s.ended) return <div className="flex min-h-screen items-center justify-center bg-white text-3xl font-bold text-slate-800">{L('The live lesson ended', 'الحصة المباشرة خلصت')}</div>
  const step = lesson.steps[Math.min(s.step, lesson.steps.length - 1)]
  return (
    <div className="keep-light min-h-screen bg-white p-6">
      <div className="mb-4 flex items-center justify-between gap-4 text-slate-600">
        <span className="text-lg font-semibold">{lesson.number}. {lesson.title}</span>
        <button type="button" onClick={() => setShowCode(!showCode)} className="rounded-xl bg-slate-100 px-4 py-2 text-lg">{L('Code', 'الكود')}: <b className="tracking-widest text-slate-900">{s.code}</b> · {s.joined} {L('in', 'دخلوا')}</button>
      </div>
      {s.locked && <div className="mb-4 flex items-center justify-center gap-3 rounded-2xl bg-indigo-700 p-4 text-2xl font-bold text-white"><Eye className="h-8 w-8" />{L('Eyes on me 👀', 'كله يبص عليّا 👀')}</div>}
      {showCode ? (
        <div className="flex flex-col items-center gap-4 py-8">
          <p className="text-3xl font-bold text-slate-900">{L('Join from your device', 'ادخل من جهازك')}</p>
          {qr && <img src={qr} alt="QR" className="h-72 w-72" />}
          <p className="text-2xl text-slate-700">{L('or open', 'أو افتح')} <b>{typeof window !== 'undefined' ? window.location.host : ''}/live</b> {L('and type', 'واكتب')}</p>
          <p className="text-7xl font-black tracking-[0.3em] text-indigo-700">{s.code}</p>
        </div>
      ) : step ? <div className="mx-auto max-w-5xl text-xl"><LiveStep block={step} big /></div> : null}
      <p className="mt-4 text-center text-sm text-slate-400">{s.step + 1} / {lesson.steps.length}</p>
    </div>
  )
}
