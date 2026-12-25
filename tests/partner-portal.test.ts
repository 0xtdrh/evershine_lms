/** Partners B1: the pure rules of the partner portal + the two holes closed with it (travel time, intensive camp). */
import { describe, expect, it } from 'vitest'
import { partnerDoor, portalNeedsSignIn } from '@/lib/partner-portal/access'
import {
  attendancePct, categoryOfKind, checkStates, checksFor, cleanCoops, cleanSwitches, COOPS, coopOfShape, portalAsleep, screensFor, shapeIsIntensive,
  shapesFor, sleepAlertDue, trainerLabel, ownTrainerLabel, weekSteps, seesMoney, managesPeople, canWrite,
} from '@/lib/partner-portal/rules'
import { cleanTravel, findConflicts, travelMinutes } from '@/lib/groups/schedule-calendar'
import { relaxForIntensive } from '@/lib/lms/gate'
import { DEFAULT_SECURITY_SETTINGS, mustUseTwoFactor } from '@/lib/security/totp'
import { DEFAULT_PERMISSION_MATRIX as PERMISSIONS } from '@/lib/rbac'

describe('the door of a partner account (middleware allow-list)', () => {
  it('opens the portal and its own APIs only', () => {
    for (const p of ['/partner', '/partner/x', '/change-password', '/setup-2fa', '/api/partner-portal/home', '/api/partner-portal/groups/abc', '/api/users/change-password', '/api/security/two-factor/setup']) expect(partnerDoor(p), p).toBe('OPEN')
  })
  it('refuses every staff API, also look-alike paths', () => {
    for (const p of ['/api/students', '/api/partners', '/api/partners/x/portal', '/api/groups', '/api/me/permissions', '/api/today', '/api/search', '/api/partner-portalx', '/api/partner-portal-admin', '/api/upload', '/api/guardian-portal/wallet', '/api/users/change-password-x']) expect(partnerDoor(p), p).toBe('API_REFUSED')
  })
  it('sends every other page back to the portal', () => {
    for (const p of ['/dashboard', '/dashboard/partners', '/reports/partner/1', '/partnerx', '/', '/receipts/1', '/card/TN-1']) expect(partnerDoor(p), p).toBe('PAGE_REFUSED')
  })
  it('the portal needs a sign-in, the password link page does not', () => {
    expect(portalNeedsSignIn('/partner')).toBe(true)
    expect(portalNeedsSignIn('/partner/anything')).toBe(true)
    expect(portalNeedsSignIn('/partner/setup/abc')).toBe(false)
    expect(portalNeedsSignIn('/partners')).toBe(false)
  })
  it('the PARTNER role has no staff permission at all', () => {
    const row = (PERMISSIONS as unknown as Record<string, Record<string, string[]>>).PARTNER
    expect(row).toBeTruthy()
    expect(Object.values(row).every((a) => a.length === 0)).toBe(true)
  })
})

describe('screens by way of working and role', () => {
  it('a referral body gets its link, no groups', () => {
    expect(screensFor(['REFERRAL'], 'MANAGER')).toEqual(['home', 'register', 'referral', 'people', 'start'])
  })
  it('a sponsor reads the seats', () => {
    expect(screensFor(['SPONSOR'], 'VIEWER')).toEqual(['home', 'register', 'seats', 'start'])
  })
  it('teaching kinds get groups + today; only the manager gets people', () => {
    for (const c of ['HOSTING', 'PROGRAMME', 'LICENCE'] as const) {
      expect(screensFor([c], 'COORDINATOR')).toEqual(['home', 'groups', 'today', 'requests', 'register', 'reports', 'start'])
      expect(screensFor([c], 'MANAGER')).toContain('people')
    }
  })
  it('several ways add up', () => {
    expect(screensFor(['HOSTING', 'REFERRAL', 'SPONSOR'], 'MANAGER')).toEqual(['home', 'groups', 'today', 'requests', 'register', 'referral', 'seats', 'reports', 'people', 'start'])
  })
  it('roles: money and people = manager; a viewer writes nothing', () => {
    expect([seesMoney('MANAGER'), seesMoney('COORDINATOR'), seesMoney('VIEWER')]).toEqual([true, false, false])
    expect([managesPeople('MANAGER'), managesPeople('COORDINATOR')]).toEqual([true, false])
    expect([canWrite('COORDINATOR'), canWrite('VIEWER')]).toEqual([true, false])
  })
})

describe('cleaning what comes from outside', () => {
  it('coops: unknown dropped, never empty, no repeats', () => {
    expect(cleanCoops(['REFERRAL', 'x', 'REFERRAL'])).toEqual(['REFERRAL'])
    expect(cleanCoops('nope')).toEqual(['HOSTING'])
    expect(cleanCoops([], ['SPONSOR'])).toEqual(['SPONSOR'])
  })
  it('switches: only true is true; the sleep days stay in 3..90', () => {
    expect(cleanSwitches({ showTrainerName: 'yes', noNames: true, cancelRule: 'DROP', sleepDays: 1 })).toEqual({ showTrainerName: false, official: false, noNames: true, seasonal: false, showOurBranches: false, cancelRule: 'ASK' })
    expect(cleanSwitches({ sleepDays: 21, cancelRule: 'CLOSED' }).sleepDays).toBe(21)
    expect(cleanSwitches(null).cancelRule).toBe('ASK')
  })
  it('every old partner kind falls in a category', () => {
    for (const k of ['SCHOOL', 'NURSERY', 'CENTER', 'COMPANY', 'NGO', 'GOVERNMENT', 'OTHER', null]) expect(categoryOfKind(k)).toBeTruthy()
  })
  it('shapes: every way of working that has programmes offers at least one (a referral body has none); a camp is intensive', () => {
    for (const c of COOPS) if (c !== 'REFERRAL') expect(shapesFor([c]).length, c).toBeGreaterThan(0)
    expect(shapesFor(['REFERRAL'])).toEqual([])
    expect(shapeIsIntensive('CAMP')).toBe(true)
    expect(shapeIsIntensive('GROUPS')).toBe(false)
    expect(coopOfShape('SEATS', ['HOSTING', 'SPONSOR'])).toBe('SPONSOR')
  })
  it('our instructor has no name unless the partner switch says so', () => {
    expect(trainerLabel('Omar', false).en).toBe('TechNova instructor')
    expect(trainerLabel('Omar', true).ar).toBe('Omar')
    expect(trainerLabel(null, true).ar).toBe('مدرب TechNova')
    expect(ownTrainerLabel('رنا').ar).toBe('مدرّسكم: رنا') // S2572: the body's own instructor
  })
  it('attendance %', () => {
    expect(attendancePct(3, 4)).toBe(75)
    expect(attendancePct(0, 0)).toBeNull()
  })
})

describe('the check before the start + the first week', () => {
  it('automatic rows follow the facts, the rest follow the ticks', () => {
    const none = checkStates(['HOSTING'], { contracts: 0, deals: 0, places: 0, programmes: 0, managers: 0 }, new Set())
    expect(none.ready).toBe(false)
    expect(none.done).toBe(0)
    const all = checkStates(['HOSTING'], { contracts: 1, deals: 1, places: 1, programmes: 1, managers: 1 }, new Set(checksFor(['HOSTING']).filter((c) => !c.auto).map((c) => c.key)))
    expect(all.ready).toBe(true)
    expect(all.done).toBe(all.total)
  })
  it('a referral body is not asked about rooms or a place', () => {
    const keys = checksFor(['REFERRAL']).map((c) => c.auto)
    expect(keys).not.toContain('PLACE')
  })
  it('the first week has steps for every way of working, each on a screen the person has', () => {
    for (const c of COOPS) for (const r of ['MANAGER', 'COORDINATOR', 'VIEWER'] as const) {
      const steps = weekSteps([c], r)
      expect(steps.length, `${c} ${r}`).toBeGreaterThan(0)
      const screens = screensFor([c], r)
      for (const s of steps) expect(screens, `${c} ${r} ${s.key}`).toContain(s.screen)
    }
  })
})

describe('S803: the portal is asleep', () => {
  const now = new Date('2026-12-20T10:00:00Z')
  const d = (iso: string) => new Date(iso)
  it('no accounts = not asleep', () => expect(portalAsleep({ accounts: 0, lastSeenAt: null, firstAccountAt: null, now }).asleep).toBe(false))
  it('13 days = awake, 14 = asleep', () => {
    expect(portalAsleep({ accounts: 2, lastSeenAt: d('2026-12-07T11:00:00Z'), firstAccountAt: null, now }).asleep).toBe(false)
    expect(portalAsleep({ accounts: 2, lastSeenAt: d('2026-12-06T09:00:00Z'), firstAccountAt: null, now })).toEqual({ asleep: true, days: 14 })
  })
  it('never opened: counted from the first account', () => {
    expect(portalAsleep({ accounts: 1, lastSeenAt: null, firstAccountAt: d('2026-11-01T00:00:00Z'), now }).asleep).toBe(true)
    expect(portalAsleep({ accounts: 1, lastSeenAt: null, firstAccountAt: d('2026-12-15T00:00:00Z'), now }).asleep).toBe(false)
  })
  it('the partner’s own number of days wins', () => {
    expect(portalAsleep({ accounts: 1, lastSeenAt: d('2026-12-10T00:00:00Z'), firstAccountAt: null, now, days: 7 }).asleep).toBe(true)
  })
  it('one alert per period', () => {
    expect(sleepAlertDue(true, null, now)).toBe(true)
    expect(sleepAlertDue(true, d('2026-12-15T00:00:00Z'), now)).toBe(false)
    expect(sleepAlertDue(true, d('2026-12-01T00:00:00Z'), now)).toBe(true)
    expect(sleepAlertDue(false, null, now)).toBe(false)
  })
})

describe('hole 1: travel time between places', () => {
  const row = (teacherId: string, time: string, placeId: string, extra: Record<string, unknown> = {}) => ({ teacherId, date: '2026-12-14', time, status: 'SCHEDULED' as const, placeId, ...extra })
  const travel = [{ a: 'P1', b: 'P2', minutes: 45 }]
  it('without options the old rule stays (same minute only)', () => {
    expect([...findConflicts([row('T', '16:00', 'P1'), row('T', '16:30', 'P2')])]).toEqual([])
    expect([...findConflicts([row('T', '16:00', 'P1'), row('T', '16:00', 'P2')])].sort()).toEqual([0, 1])
  })
  it('overlapping sessions clash', () => {
    expect([...findConflicts([row('T', '16:00', 'P1'), row('T', '16:30', 'P1')], { defaultMinutes: 60 })].sort()).toEqual([0, 1])
  })
  it('back to back in the same place is fine', () => {
    expect(findConflicts([row('T', '16:00', 'P1'), row('T', '17:00', 'P1')], { defaultMinutes: 60, travel }).size).toBe(0)
  })
  it('back to back in two places needs the travel time', () => {
    expect(findConflicts([row('T', '16:00', 'P1'), row('T', '17:30', 'P2')], { defaultMinutes: 60, travel }).size).toBe(2)
    expect(findConflicts([row('T', '16:00', 'P1'), row('T', '17:45', 'P2')], { defaultMinutes: 60, travel }).size).toBe(0)
  })
  it('the session length of the group counts; an online session needs no travel', () => {
    expect(findConflicts([row('T', '16:00', 'P1', { minutes: 120 }), row('T', '17:30', 'P1')], { defaultMinutes: 60 }).size).toBe(2)
    expect(findConflicts([row('T', '16:00', 'P1'), row('T', '17:00', 'P2', { mode: 'ONLINE' })], { defaultMinutes: 60, travel }).size).toBe(0)
  })
  it('two instructors, cancelled sessions and holidays never clash', () => {
    expect(findConflicts([row('A', '16:00', 'P1'), row('B', '16:00', 'P1')], { defaultMinutes: 60 }).size).toBe(0)
    expect(findConflicts([row('T', '16:00', 'P1'), row('T', '16:00', 'P1', { status: 'CANCELLED' })], { defaultMinutes: 60 }).size).toBe(0)
  })
  it('pairs: either direction, same place = 0, bad rows dropped', () => {
    expect(travelMinutes(travel, 'P2', 'P1')).toBe(45)
    expect(travelMinutes(travel, 'P1', 'P1')).toBe(0)
    expect(travelMinutes(travel, 'P1', 'P9')).toBe(0)
    expect(cleanTravel({ pairs: [{ a: 'P1', b: 'P1', minutes: 5 }, { a: 'P1', b: 'P2', minutes: -3 }, { a: 'P1', b: 'P2', minutes: 30 }, { a: 'P2', b: 'P1', minutes: 99 }, 'x'] })).toEqual([{ a: 'P1', b: 'P2', minutes: 30 }])
  })
})

describe('hole 2: an intensive camp does not wait between lessons', () => {
  it('drops only the waiting conditions', () => {
    expect(relaxForIntensive({ content: true, minGapHours: 24, daysSinceStart: 7 })).toMatchObject({ content: true, minGapHours: null, daysSinceStart: null })
  })
  it('a gate that was only waiting disappears', () => {
    expect(relaxForIntensive({ minGapHours: 48 })).toBeNull()
    expect(relaxForIntensive(null)).toBeNull()
  })
})

describe('two-step sign-in for partner accounts (the owner’s switch)', () => {
  const s = (roles: string[]) => ({ ...DEFAULT_SECURITY_SETTINGS, twoFactorRoles: roles })
  it('off by default', () => {
    expect(mustUseTwoFactor(DEFAULT_SECURITY_SETTINGS, 'PARTNER', 'MANAGER')).toBe(false)
  })
  it('managers only, or every partner account', () => {
    expect(mustUseTwoFactor(s(['PARTNER_MANAGER']), 'PARTNER', 'MANAGER')).toBe(true)
    expect(mustUseTwoFactor(s(['PARTNER_MANAGER']), 'PARTNER', 'VIEWER')).toBe(false)
    expect(mustUseTwoFactor(s(['PARTNER']), 'PARTNER', 'VIEWER')).toBe(true)
    expect(mustUseTwoFactor(s(['PARTNER_MANAGER']), 'ADMIN', 'MANAGER')).toBe(false)
  })
})
