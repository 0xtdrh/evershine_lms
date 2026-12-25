'use client'

/**
 * Security part 2: signs a staff member out after the set minutes with no use (Settings → Sign-in security).
 * Phase 1 (owner 28/11): the warning is now a clear window with a live countdown (seconds), «Keep me signed in» and
 * «Sign out now», a short buzz on phones, and the tab title blinks so a person on another tab notices. Pure maths:
 * lib/security/idle.ts.
 */

import { useEffect, useRef, useState } from 'react'
import { signOut } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { idleState } from '@/lib/security/idle'
import { clockWarning, PHONE_CLOCK_EVENT } from '@/lib/ui/phone-clock'
import { notify } from '@/lib/notify'

const EVENTS = ['pointerdown', 'keydown', 'scroll', 'touchstart'] as const

export function IdleSignOut() {
  const [minutes, setMinutes] = useState(0)
  const [left, setLeft] = useState<number | null>(null) // seconds left while warning
  const last = useRef(Date.now())
  const warned = useRef(false)
  // S2519: a wrong clock on this device proposes the wrong day (attendance, payments): say it once, when the screens open
  useEffect(() => {
    const say = (e: Event) => { const w = clockWarning((e as CustomEvent<number>).detail); if (w) notify.warning(L(w.en, w.ar), { duration: 20_000, id: 'phone-clock' }) }
    window.addEventListener(PHONE_CLOCK_EVENT, say)
    return () => window.removeEventListener(PHONE_CLOCK_EVENT, say)
  }, [])
  useEffect(() => { fetchApi<{ idleMinutes: number }>('/api/security/policy').then((p) => setMinutes(p.idleMinutes)).catch(() => {}) }, [])

  const stay = () => {
    last.current = Date.now(); warned.current = false; setLeft(null)
    try { localStorage.setItem('tn_last_use', String(last.current)) } catch { /* private window */ }
  }
  const leave = () => void signOut({ callbackUrl: `/login?code=idle&callbackUrl=${encodeURIComponent(window.location.pathname + window.location.search)}` }) // X10: back to the same page after signing in

  useEffect(() => {
    if (!minutes) return
    // while the window is open, a stray scroll does not count: the person must press the button (or a key / tap)
    const touch = (e: Event) => { if (warned.current && e.type === 'scroll') return; stay() }
    EVENTS.forEach((e) => window.addEventListener(e, touch, { passive: true }))
    let title = document.title
    const t = setInterval(() => {
      // another tab of the same person counts as use
      try { last.current = Math.max(last.current, Number(localStorage.getItem('tn_last_use')) || 0) } catch { /* private window */ }
      const s = idleState(Date.now() - last.current, minutes)
      if (s.state === 'OUT') { clearInterval(t); leave(); return }
      if (s.state === 'WARN') {
        if (!warned.current) { warned.current = true; title = document.title; try { navigator.vibrate?.([80, 60, 80]) } catch { /* not supported */ } }
        setLeft(s.secondsLeft)
        document.title = s.secondsLeft % 2 ? `⏳ ${s.secondsLeft}s` : title
      } else {
        if (warned.current) { warned.current = false; setLeft(null) }
        if (document.title.startsWith('⏳')) document.title = title
      }
    }, 1000)
    return () => { EVENTS.forEach((e) => window.removeEventListener(e, touch)); clearInterval(t) }
  }, [minutes]) // eslint-disable-line react-hooks/exhaustive-deps

  if (left == null) return null
  const mm = Math.floor(left / 60), ss = String(left % 60).padStart(2, '0')
  return (
    <div className="fixed inset-0 z-[200] flex items-end justify-center bg-slate-900/50 p-4 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="idle-title">
      <div className="w-full max-w-sm rounded-2xl bg-white p-5 text-center shadow-2xl animate-in slide-in-from-bottom-6 duration-200">
        <p className="text-4xl">⏳</p>
        <p id="idle-title" className="mt-2 text-base font-bold text-slate-900">{L('Are you still here?', 'إنت لسه هنا؟')}</p>
        <p className="mt-1 text-sm text-slate-600">{L('Nothing was used for a while. For safety you will be signed out in', 'مفيش استخدام من فترة. علشان الأمان هتخرج بعد')}</p>
        <p className="my-3 font-mono text-4xl font-bold tabular-nums text-amber-600" dir="ltr" aria-live="polite">{mm}:{ss}</p>
        <p className="mb-4 text-xs text-slate-500">{L('Long texts you typed are kept on this device and offered back when you sign in again.', 'الكلام الطويل اللي كتبته هيتحفظ على الجهاز ده، وتلاقيه لما تدخل تاني.')}</p>
        <div className="flex flex-col gap-2 sm:flex-row-reverse">
          <button type="button" autoFocus onClick={stay} className="min-h-11 flex-1 rounded-xl bg-indigo-600 px-4 font-semibold text-white hover:bg-indigo-700">{L('Keep me signed in', 'خليني داخل')}</button>
          <button type="button" onClick={leave} className="min-h-11 flex-1 rounded-xl border border-slate-300 px-4 text-slate-700 hover:bg-slate-50">{L('Sign out now', 'اخرج دلوقتي')}</button>
        </div>
      </div>
    </div>
  )
}
