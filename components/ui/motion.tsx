'use client'

/**
 * S109 (owner 30/11): ONE set of small motions used everywhere — same speed and feel on every screen.
 *  - Buttons press in a little (components/ui/button.tsx, active:scale).
 *  - Lists / card grids: add class `tn-stagger` on the parent — the children fade up one after another (app/globals.css).
 *  - Tabs: the new tab's content fades in (components/ui/tabs.tsx).
 *  - <CountUp value={n} /> — a number counts up to its value when it first shows / when it changes.
 *  - useSavedFlash() + <SavedTick /> — a «saved ✓» moment on a save button.
 * Everything stops when the phone / computer asks for reduced motion (MotionConfig in components/providers.tsx + the
 * global reduced-motion rule in app/globals.css).
 */

import { useCallback, useEffect, useRef, useState } from 'react'
import { Check } from 'lucide-react'

export const MOTION = { fast: 150, base: 220, slow: 400, stepMs: 45 } as const

const reduced = () => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

/** pure: the number shown at progress t (0..1), eased out; keeps the decimals of the target */
export function countFrame(from: number, to: number, t: number): number {
  const k = 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3)
  const v = from + (to - from) * k
  const dec = Number.isInteger(to) ? 0 : Math.min(2, String(to).split('.')[1]?.length ?? 0)
  return Number(v.toFixed(dec))
}

/** A number that counts up to `value`. Anything that is not a plain number (e.g. «12%», «EGP 3,400») is split:
 * the first number in the text counts, the rest stays as it is. */
export function CountUp({ value, duration = MOTION.slow * 2 }: { value: number | string; duration?: number }) {
  const text = String(value)
  const m = text.match(/-?\d[\d,]*(?:\.\d+)?/)
  const target = m ? Number(m[0].replace(/,/g, '')) : NaN
  const [shown, setShown] = useState<number>(Number.isFinite(target) && !reduced() ? 0 : target)
  const last = useRef(0)
  useEffect(() => {
    if (!Number.isFinite(target)) return
    if (reduced()) { setShown(target); last.current = target; return }
    const from = last.current, start = performance.now()
    let raf = 0
    const tick = (now: number) => {
      const t = (now - start) / duration
      setShown(countFrame(from, target, t))
      if (t < 1) raf = requestAnimationFrame(tick)
      else last.current = target
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [target, duration])
  if (!m || !Number.isFinite(target)) return <>{text}</>
  const hadCommas = m[0].includes(',')
  const num = hadCommas ? shown.toLocaleString('en-US') : String(shown)
  return <span className="tabular-nums">{text.slice(0, m.index)}{num}{text.slice((m.index ?? 0) + m[0].length)}</span>
}

/** «saved ✓» for a moment after a save: const [saved, flash] = useSavedFlash(); onSuccess: flash() */
export function useSavedFlash(ms = 1600): [boolean, () => void] {
  const [on, setOn] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  const flash = useCallback(() => {
    setOn(true)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setOn(false), ms)
  }, [ms])
  return [on, flash]
}

export function SavedTick({ label }: { label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 animate-scale-in" role="status">
      <Check className="h-4 w-4" strokeWidth={3} /> {label}
    </span>
  )
}
