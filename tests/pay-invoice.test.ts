import { describe, expect, it, vi } from 'vitest'
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
import { payPlan } from '@/lib/portal/pay-plan'
import { dueSoonText } from '@/lib/fees/due-reminders'

describe('S663 pay through the wallet', () => {
  it('enough in the wallet → one tap from the wallet', () => {
    expect(payPlan(850, 900, 0)).toEqual({ kind: 'WALLET', fromWallet: 850, missing: 0, topUp: 0 })
  })
  it('not enough → top up exactly what is missing', () => {
    expect(payPlan(850, 200, 0)).toEqual({ kind: 'TOPUP', fromWallet: 200, missing: 650, topUp: 650 })
  })
  it('never under the minimum top-up; a negative wallet counts as empty', () => {
    expect(payPlan(100, 50, 200).topUp).toBe(200)
    expect(payPlan(100, -30, 0).missing).toBe(100)
  })
})

describe('S661 invoice due soon', () => {
  it('says what is left after the wallet', () => {
    expect(dueSoonText('Ali', 850, 200).messageAr).toBe('850 ج.م. المحفظة فيها 200، باقي 650 ج.م.')
    expect(dueSoonText('Mona', 850, 0, true).messageAr).toBe('باقي 850 ج.م عليها.')
    expect(dueSoonText('Ali', 850, 900).messageAr).toContain('ادفع منها بضغطة')
  })
})

import { quietNow, cairoHour } from '@/lib/push/rules'
import { sessionExpired } from '@/lib/auth.config'

describe('S659 quiet hours', () => {
  // 2026-12-09 is winter time: Cairo = UTC+2
  const at = (utcHour: number) => new Date(Date.UTC(2026, 11, 9, utcHour, 30))
  it('families get nothing 22:00–08:00 Cairo, except pickup', () => {
    expect(cairoHour(at(21))).toBe(23)
    expect(quietNow('PARENT', 'SESSION_REPORT', at(21))).toBe(true)
    expect(quietNow('PARENT', 'SESSION_REPORT', at(5))).toBe(true) // 07:30
    expect(quietNow('PARENT', 'SESSION_REPORT', at(6))).toBe(false) // 08:30
    expect(quietNow('PARENT', 'PICKUP_LATE', at(21))).toBe(false)
    expect(quietNow('TEACHER', 'SESSION_REPORT', at(21))).toBe(false)
  })
})

describe('S594 session length', () => {
  const h = 3_600_000
  it('parents 30 days, staff 8 hours from the last refresh', () => {
    const now = Date.now()
    expect(sessionExpired('PARENT', now - 10 * 24 * h, now)).toBe(false)
    expect(sessionExpired('PARENT', now - 31 * 24 * h, now)).toBe(true)
    expect(sessionExpired('ADMIN', now - 7 * h, now)).toBe(false)
    expect(sessionExpired('ADMIN', now - 9 * h, now)).toBe(true)
    expect(sessionExpired('ADMIN', undefined, now)).toBe(false)
  })
})

import { cleanBatch, mostTapped } from '@/lib/perf/rules'

describe('S593 anonymous taps', () => {
  it('only «screen:part» names pass — never an id or free text', () => {
    const out = cleanBatch([{ kind: 'TAP', path: 'home:kid-card', ms: 5 }, { kind: 'TAP', path: 'home:cmxghxns907463km61od6ei2s' }, { kind: 'TAP', path: 'Mona Ali' }])
    expect(out).toEqual([{ kind: 'TAP', path: 'home:kid-card', ms: 0 }])
  })
  it('most tapped first, with the period before', () => {
    const r = (path: string, count: number) => ({ kind: 'TAP' as const, path, count, totalMs: 0, maxMs: 0, slowCount: 0 })
    expect(mostTapped([r('home:a', 2), r('home:b', 5), r('home:a', 4)], [r('home:b', 1)])).toEqual([{ path: 'home:a', count: 6, prev: 0 }, { path: 'home:b', count: 5, prev: 1 }])
  })
})
