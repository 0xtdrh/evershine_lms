import { describe, expect, it } from 'vitest'
import { cleanQuiet, isQuiet, lastNight, QUIET_DEFAULTS, quietFor, quietSchema } from '@/lib/quiet/rules'

// 2026-12-20 is winter time (Cairo = UTC+2), 2026-07-19 summer time (UTC+3)
const winter = (h: number, m = 0) => new Date(Date.UTC(2026, 11, 20, h - 2, m))

describe('S1353 quiet hours', () => {
  it('02:00 to 08:00 by default; the end itself is allowed', () => {
    expect([winter(1, 59), winter(2), winter(7, 59), winter(8), winter(23)].map((t) => isQuiet(QUIET_DEFAULTS, t))).toEqual([false, true, true, false, false])
    expect(isQuiet(QUIET_DEFAULTS, new Date('2026-07-19T04:59:00Z'))).toBe(true) // 07:59 summer
    expect(isQuiet(QUIET_DEFAULTS, new Date('2026-07-19T05:00:00Z'))).toBe(false) // 08:00 summer
  })
  it('hours that pass midnight, minutes, and the switch', () => {
    const s = { on: true, from: '22:30', to: '09:15' }
    expect([winter(22, 29), winter(22, 30), winter(0), winter(9, 14), winter(9, 15)].map((t) => isQuiet(s, t))).toEqual([false, true, true, true, false])
    expect(isQuiet({ ...s, on: false }, winter(3))).toBe(false)
  })
  it('only families, and a pickup always rings', () => {
    expect(quietFor(QUIET_DEFAULTS, 'PARENT', 'SESSION_REPORT', winter(3))).toBe(true)
    expect(quietFor(QUIET_DEFAULTS, 'PARENT', 'PICKUP_LATE', winter(3))).toBe(false)
    expect(quietFor(QUIET_DEFAULTS, 'TEACHER', 'SESSION_REPORT', winter(3))).toBe(false)
  })
  it('the night that just ended', () => {
    const n = lastNight({ on: true, from: '22:00', to: '08:00' }, winter(8, 40))
    expect([n.start, n.end, n.minutesAgo]).toEqual([winter(-2), winter(8), 40])
    expect(lastNight(QUIET_DEFAULTS, winter(8)).start).toEqual(winter(2))
  })
  it('refuses the same start and end and bad times; broken stored values fall back', () => {
    expect(quietSchema.safeParse({ on: true, from: '08:00', to: '08:00' }).success).toBe(false)
    expect(quietSchema.safeParse({ on: true, from: '25:00', to: '08:00' }).success).toBe(false)
    expect(cleanQuiet({ from: 'x' })).toEqual(QUIET_DEFAULTS)
    expect(cleanQuiet({ on: false })).toEqual({ ...QUIET_DEFAULTS, on: false })
  })
})
