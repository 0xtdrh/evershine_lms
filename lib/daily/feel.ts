/**
 * N4 S2011: a soft sound + a short buzz after an answer — a real game feel. Off when the family chose «quiet»
 * (localStorage tn_daily_quiet = 1). The buzz is also off when the device asks for reduced motion. Never throws.
 */
export const quietKey = 'tn_daily_quiet'
export const isQuiet = () => { try { return localStorage.getItem(quietKey) === '1' } catch { return false } }
export const setQuiet = (q: boolean) => { try { localStorage.setItem(quietKey, q ? '1' : '0') } catch { /* private mode */ } }
export const lessMotion = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches } catch { return false } }

let ctx: AudioContext | null = null
export function feel(right: boolean) {
  if (typeof window === 'undefined' || isQuiet()) return
  try {
    const C = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
    if (C) {
      ctx ??= new C()
      const notes = right ? [523, 659, 784] : [330, 262]
      notes.forEach((f, i) => {
        const o = ctx!.createOscillator(), g = ctx!.createGain(), t = ctx!.currentTime + i * 0.09
        o.type = 'sine'; o.frequency.value = f
        g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.12, t + 0.02); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18)
        o.connect(g).connect(ctx!.destination); o.start(t); o.stop(t + 0.2)
      })
    }
    if (!lessMotion()) navigator.vibrate?.(right ? 30 : [20, 40, 20])
  } catch { /* no sound on this device */ }
}
