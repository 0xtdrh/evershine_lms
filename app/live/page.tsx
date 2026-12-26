'use client'

/**
 * Item 8-أ — the student's live lesson. A signed-in student joins at once (no code). A shared branch device: type the class code
 * from the projector, pick your name, wait for the instructor's OK. Then the device follows the instructor's step every 3 seconds;
 * «eyes on me» covers the screen. The whole lesson is loaded once (S233).
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { TeamDevice } from '@/components/lesson-plan/TeamDevice'
import { LiveStep } from '@/components/live/LiveStep'
import type { Block } from '@/components/curriculum/BlockView'
import { POLL_MS } from '@/lib/live/rules'
import { Eye, Loader2 } from 'lucide-react'

type Poll = { approved: boolean; step: number; locked: boolean; version: number; ended: boolean }
const KEY = 'tn_live_device'
const store = { get: (k: string) => { try { return localStorage.getItem(k) } catch { return null } }, set: (k: string, v: string) => { try { localStorage.setItem(k, v) } catch { /* ignore */ } } }

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, { ...init, headers: { 'Content-Type': 'application/json' }, cache: 'no-store' })
  const j = await r.json().catch(() => ({}))
  if (!r.ok || j.success === false) throw new Error(j?.error?.message ?? 'Error')
  return j.data as T
}

function deviceKey() {
  let k = store.get(KEY)
  if (!k) { k = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join(''); store.set(KEY, k) }
  return k
}

export default function LivePage() {
  useI18n()
  const [token, setToken] = useState<string | null>(null)
  const [phase, setPhase] = useState<'checking' | 'code' | 'names' | 'follow'>('checking')
  const [code, setCode] = useState('')
  const [names, setNames] = useState<{ studentId: string; name: string; taken: boolean }[]>([])
  const [err, setErr] = useState('')
  const [poll, setPoll] = useState<Poll | null>(null)
  const [lesson, setLesson] = useState<{ title: string; steps: Block[] } | null>(null)
  const loadedVersion = useRef<number | null>(null)
  const [offline, setOffline] = useState(false)

  // a signed-in student: join at once; else the code (or the code from ?c= / the QR)
  useEffect(() => {
    const qc = new URLSearchParams(window.location.search).get('c')
    if (qc) setCode(qc)
    call<{ token: string } | null>('/api/live/join-account', { method: 'POST' })
      .then((r) => { if (r?.token) { setToken(r.token); setPhase('follow') } else if (qc?.length === 6) findNames(qc); else setPhase('code') })
      .catch(() => (qc?.length === 6 ? findNames(qc) : setPhase('code')))
  }, [])

  // eslint-disable-next-line react-hooks/exhaustive-deps
  async function findNames(c?: string) {
    setErr('')
    try { setNames((await call<{ names: typeof names }>(`/api/live/code/${(c ?? code).replace(/\D/g, '')}`)).names); setPhase('names') } catch (e) { setErr((e as Error).message); setPhase('code') }
  }
  const pickName = async (studentId: string) => {
    setErr('')
    try { const r = await call<{ token: string }>('/api/live/join', { method: 'POST', body: JSON.stringify({ code, studentId, deviceKey: deviceKey() }) }); setToken(r.token); setPhase('follow') } catch (e) { setErr((e as Error).message) }
  }

  const tick = useCallback(async () => {
    if (!token) return
    try {
      const p = await call<Poll>(`/api/live/poll?t=${encodeURIComponent(token)}&h=${document.hidden ? 1 : 0}&s=${poll?.step ?? ''}`)
      setPoll(p); setOffline(false); setErr('')
      if (p.approved && !lesson) {
        const c = await call<{ title: string; steps: Block[] }>(`/api/live/content?t=${encodeURIComponent(token)}&k=student`)
        setLesson(c); loadedVersion.current = p.version
      }
    } catch (e) {
      // S181: the network dropped — keep the step on screen and try again
      if (e instanceof TypeError || /fetch|network/i.test((e as Error).message)) setOffline(true)
      else setErr((e as Error).message)
    }
  }, [token, lesson, poll?.step])

  useEffect(() => {
    if (phase !== 'follow' || !token) return
    tick()
    const t = setInterval(tick, POLL_MS)
    const vis = () => tick()
    document.addEventListener('visibilitychange', vis)
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', vis) }
  }, [phase, token, tick])

  const box = 'mx-auto flex min-h-screen max-w-2xl flex-col gap-3 bg-white p-4'
  if (phase === 'checking') return <div className={box}><Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-indigo-500" /></div>
  if (phase === 'code') return (
    <div className={box}>
      <h1 className="mt-10 text-center text-2xl font-bold text-slate-900">{L('Join the live lesson', 'ادخل الحصة المباشرة')}</h1>
      <p className="text-center text-sm text-slate-500">{L('Type the code on the instructor’s screen', 'اكتب الكود اللي على شاشة المدرب')}</p>
      <input inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))} className="mx-auto h-16 w-56 rounded-2xl border-2 border-slate-200 text-center text-3xl tracking-[0.3em]" placeholder="000000" />
      <button type="button" disabled={code.length !== 6} onClick={() => findNames()} className="mx-auto h-12 w-56 rounded-2xl bg-indigo-600 text-lg font-semibold text-white disabled:opacity-40">{L('Next', 'التالي')}</button>
      {err && <p className="text-center text-sm text-rose-600">{err}</p>}
    </div>
  )
  if (phase === 'names') return (
    <div className={box}>
      <h1 className="mt-6 text-center text-xl font-bold text-slate-900">{L('Who are you?', 'إنت مين؟')}</h1>
      <div className="grid grid-cols-2 gap-2">
        {names.map((n) => <button key={n.studentId} type="button" disabled={n.taken} onClick={() => pickName(n.studentId)} className="min-h-14 rounded-2xl border-2 border-slate-200 px-2 text-base font-semibold text-slate-800 disabled:opacity-30">{n.name}</button>)}
      </div>
      {err && <p className="text-center text-sm text-rose-600">{err}</p>}
      <button type="button" onClick={() => setPhase('code')} className="text-sm text-slate-500">{L('Back', 'رجوع')}</button>
    </div>
  )
  if (!poll) return <div className={box}><Loader2 className="mx-auto mt-20 h-8 w-8 animate-spin text-indigo-500" /></div>
  if (poll.ended) return <div className={box}><p className="mt-20 text-center text-xl font-semibold text-slate-800">{L('The live lesson ended. Well done! 🎉', 'الحصة المباشرة خلصت. برافو! 🎉')}</p></div>
  if (!poll.approved) return <div className={box}><p className="mt-20 text-center text-lg text-slate-700">{L('Waiting for the instructor to let you in…', 'مستني المدرب يدخّلك…')}</p><Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-500" /></div>
  const step = lesson?.steps[Math.min(poll.step, (lesson?.steps.length ?? 1) - 1)]
  return (
    <div className={box}>
      {poll.locked && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-3 bg-indigo-700 text-white">
          <Eye className="h-14 w-14" />
          <p className="text-2xl font-bold">{L('Eyes on the instructor 👀', 'بص على المدرب 👀')}</p>
        </div>
      )}
      <div className="flex items-center justify-between text-xs text-slate-500"><span>{lesson?.title}</span><span>{lesson && !lesson.steps.length ? '' : `${(poll.step ?? 0) + 1} / ${lesson?.steps.length ?? '…'}`}</span></div>
      {token && <TeamDevice token={token} version={poll.version} />}
      {step ? <LiveStep block={step} /> : lesson ? <p className="mt-10 text-center text-xl font-semibold text-slate-800">{L('Look at your instructor and work with your hands 🛠️', 'خليك مع المدرب، الشغل بإيدينا النهارده 🛠️')}</p> : <Loader2 className="mx-auto h-8 w-8 animate-spin text-indigo-500" />}
      {offline && <p className="text-center text-xs text-amber-700">{L('Connection lost — trying again…', 'الاتصال فصل — بنحاول تاني…')}</p>}
      {err && <p className="text-center text-xs text-rose-600">{err}</p>}
    </div>
  )
}
