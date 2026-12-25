import { describe, expect, it } from 'vitest'
import {
  DEFAULT_BOARD as S, badTimeSchema, bestMonth, boardSettingsSchema, deskFor, firstTouch, needsWorkshop, nextStepOf, readBadTimes, resultOf, stageOf, stateOf, stayed, worthOf, type SchoolFacts,
} from '@/lib/schools/board-rules'
import { weeklyText } from '@/lib/schools/board-text'

const today = '2027-01-10'
const facts = (p: Partial<SchoolFacts> = {}): SchoolFacts => ({
  crm: 'OPEN', contacted: true, lastContactDays: 2, ageDays: 5, workshops: { done: 0, next: null, lastDaysAgo: null }, hasCode: false,
  came: 0, usedCode: 0, booked: 0, paid: 0, offer: null, dealWon: false, partner: null, ...p,
})
const partner = (p: Partial<NonNullable<SchoolFacts['partner']>> = {}) => ({ active: true, signed: true, activeGroups: 1, contractDaysLeft: null, ...p })
const step = (f: SchoolFacts, bad = [], quiet: string | null = null) => nextStepOf(f, S, today, bad, quiet).key

describe('schools board: the stage comes from what happened', () => {
  it('walks from interested to a working partner', () => {
    expect(stageOf(facts({ contacted: false }))).toBe('INTERESTED')
    expect(stageOf(facts())).toBe('TALKING')
    expect(stageOf(facts({ workshops: { done: 0, next: '2027-01-20', lastDaysAgo: null } }))).toBe('WORKSHOP')
    expect(stageOf(facts({ workshops: { done: 1, next: null, lastDaysAgo: 3 }, booked: 2 }))).toBe('BOOKED')
    expect(stageOf(facts({ booked: 2, offer: { status: 'SENT', days: 1, validUntil: null } }))).toBe('OFFER')
    expect(stageOf(facts({ offer: { status: 'ACCEPTED', days: 1, validUntil: null } }))).toBe('AGREED')
    expect(stageOf(facts({ partner: partner({ activeGroups: 0 }) }))).toBe('AGREED')
    expect(stageOf(facts({ partner: partner() }))).toBe('WORKING')
  })
  it('a refused offer does not hide that children booked; a stopped partner leaves the board', () => {
    expect(stageOf(facts({ booked: 3, offer: { status: 'DECLINED', days: 1, validUntil: null } }))).toBe('BOOKED')
    expect(stateOf(facts({ partner: partner({ active: false }) }))).toBe('STOPPED')
    expect(stateOf(facts({ crm: 'LOST' }))).toBe('LOST')
    expect(stateOf(facts({ crm: 'LOST', partner: partner() }))).toBe('OPEN')
  })
})

describe('worth a contract (S1728)', () => {
  it('ten paying children, or a fifth of ten who came', () => {
    expect(worthOf(facts({ came: 60, paid: 10 }), S)!.level).toBe('YES')
    expect(worthOf(facts({ came: 10, paid: 2 }), S)!.level).toBe('YES')
    expect(worthOf(facts({ came: 11, paid: 2 }), S)).toMatchObject({ level: 'NO', pct: 18, need: 8 })
  })
  it('one of two is not a fifth of a crowd; six of a big crowd is close', () => {
    expect(worthOf(facts({ came: 2, paid: 1 }), S)!.level).toBe('NO')
    expect(worthOf(facts({ came: 50, paid: 6 }), S)).toMatchObject({ level: 'CLOSE', need: 4 })
  })
  it('children who came by the code only are counted in the share (never more than 100%)', () => {
    expect(worthOf(facts({ came: 0, booked: 5, paid: 5 }), S)!.pct).toBe(100)
  })
  it('nothing to say once it agreed or left', () => {
    expect(worthOf(facts({ paid: 20, partner: partner() }), S)).toBeNull()
    expect(worthOf(facts({ paid: 20, crm: 'LOST' }), S)).toBeNull()
  })
})

describe('the no-workshop reminder (S1730)', () => {
  const old = facts({ workshops: { done: 1, next: null, lastDaysAgo: 60 } })
  it('from 60 days on, not before, not when one is planned', () => {
    expect(needsWorkshop(old, S, today, [], null)).toBe(true)
    expect(needsWorkshop(facts({ workshops: { done: 1, next: null, lastDaysAgo: 59 } }), S, today, [], null)).toBe(false)
    expect(needsWorkshop(facts({ workshops: { done: 1, next: '2027-02-01', lastDaysAgo: 90 } }), S, today, [], null)).toBe(false)
  })
  it('a school that never had one counts from the day it came', () => {
    expect(needsWorkshop(facts({ ageDays: 61 }), S, today, [], null)).toBe(true)
    expect(needsWorkshop(facts({ ageDays: 10 }), S, today, [], null)).toBe(false)
  })
  it('exam days, «not before», partners and 0 = quiet', () => {
    expect(needsWorkshop(old, S, today, [{ from: '2027-01-10', to: '2027-01-10', label: '' }], null)).toBe(false)
    expect(needsWorkshop(old, S, today, [], today)).toBe(false)
    expect(needsWorkshop(old, S, today, [], '2027-01-09')).toBe(true)
    expect(needsWorkshop({ ...old, partner: partner() }, S, today, [], null)).toBe(false)
    expect(needsWorkshop(old, { ...S, quietDays: 0 }, today, [], null)).toBe(false)
  })
})

describe('the one next step', () => {
  it('follows the stage', () => {
    expect(step(facts({ contacted: false }))).toBe('CALL')
    expect(step(facts())).toBe('PLAN_WORKSHOP')
    expect(step(facts({ lastContactDays: 8 }))).toBe('FOLLOW')
    expect(step(facts({ workshops: { done: 0, next: '2027-01-20', lastDaysAgo: null } }))).toBe('MAKE_CODE')
    expect(step(facts({ workshops: { done: 0, next: '2027-01-20', lastDaysAgo: null }, hasCode: true }))).toBe('WORKSHOP_SOON')
    expect(step(facts({ came: 30, paid: 12, booked: 14, workshops: { done: 1, next: null, lastDaysAgo: 5 } }))).toBe('SEND_OFFER')
    expect(step(facts({ offer: { status: 'SENT', days: 2, validUntil: null } }))).toBe('NONE')
    expect(step(facts({ offer: { status: 'SENT', days: 3, validUntil: null } }))).toBe('CHASE_OFFER')
    expect(step(facts({ offer: { status: 'SENT', days: 3, validUntil: '2027-01-09' } }))).toBe('OFFER_ENDED')
    expect(step(facts({ offer: { status: 'ACCEPTED', days: 3, validUntil: null } }))).toBe('MAKE_PARTNER')
    expect(step(facts({ partner: partner({ signed: false }) }))).toBe('SIGN')
    expect(step(facts({ partner: partner({ activeGroups: 0 }) }))).toBe('OPEN_GROUP')
    expect(step(facts({ partner: partner({ contractDaysLeft: 30 }) }))).toBe('RENEW')
    expect(step(facts({ partner: partner({ contractDaysLeft: 31 }) }))).toBe('NONE')
    expect(step(facts({ crm: 'LOST', contacted: false }))).toBe('NONE')
  })
})

describe('whose family is it, and the money', () => {
  it('a family belongs to the first school that reached it', () => {
    const m = firstTouch([{ school: 'B', family: 'x', at: 20 }, { school: 'A', family: 'x', at: 10 }, { school: 'B', family: 'y', at: 5 }])
    expect(m.get('x')!.school).toBe('A'); expect(m.get('y')!.school).toBe('B')
  })
  it('stayed counts only who started 90 days ago', () => {
    const now = Date.parse('2027-01-10T00:00:00Z'), d = (n: number) => now - n * 86_400_000
    expect(stayed([{ start: d(90), active: true }, { start: d(200), active: false }, { start: d(89), active: true }], now)).toEqual({ stayed: 1, of: 2 })
  })
  it('net and the cost of a paying child; nobody paid = no cost per child', () => {
    expect(resultOf(1000, 400, 4)).toEqual({ income: 1000, cost: 400, net: 600, perPaying: 100 })
    expect(resultOf(0, 400, 0).perPaying).toBeNull()
  })
  it('best month needs two workshops and somebody who came', () => {
    expect(bestMonth([{ date: '2027-01-02', came: 30 }])).toBeNull()
    expect(bestMonth([{ date: '2026-01-02', came: 30 }, { date: '2027-01-02', came: 10 }, { date: '2026-11-02', came: 25 }])).toEqual({ month: 11, came: 25, workshops: 1 })
    expect(bestMonth([{ date: '2026-01-02', came: 0 }, { date: '2026-02-02', came: 0 }])).toBeNull()
  })
})

describe('settings, exam days and the weekly text', () => {
  it('refuses bad numbers and reversed days; a broken saved value is ignored', () => {
    expect(boardSettingsSchema.safeParse({ worthPaid: 0 }).success).toBe(false)
    expect(boardSettingsSchema.safeParse({ weeklyDay: 7 }).success).toBe(false)
    expect(badTimeSchema.safeParse({ from: '2027-01-10', to: '2027-01-09' }).success).toBe(false)
    expect(readBadTimes('x')).toEqual([])
  })
  it('the owner reads the money and the problems, a branch manager never sees money', () => {
    const rows = [{ name: 'النيل', came: 30, paid: 4, step: { urgent: true, ar: 'مضّوا العقد', en: 'Sign the contract' } }]
    const owner = weeklyText(rows, { families: 3, bookings: 2, collected: 1500, complaints: 0, overdue: 5, losing: 1 })
    expect(owner.ar).toContain('1,500 ج.م'); expect(owner.ar).toContain('فواتير متأخرة: 5'); expect(owner.ar).not.toContain('شكاوى')
    const manager = weeklyText(rows, null)
    expect(manager.ar).not.toContain('ج.م'); expect(manager.ar).toContain('النيل — مضّوا العقد')
  })
})

describe('the settings of a school that is linked and unlinked (S2529)', () => {
  const d = (id: string, contactId: string | null, partnerId: string | null, x: object = {}) => ({ id, contactId, partnerId, schoolId: null, codeBatch: null, eventIds: null, target: null, badTimes: null, quietUntil: null, ...x })
  const here = new Set(['p1'])
  it('a file joins a partner that has its own: the partner\'s come first, the rest from the file, workshops of both', () => {
    const r = deskFor([d('f', 'c1', null, { target: 5, codeBatch: 'NILE', eventIds: ['e1'] }), d('p', null, 'p1', { target: 40, eventIds: ['e2'] })], 'p1', ['c1'], here)
    expect(r.desk).toMatchObject({ id: 'p', target: 40, codeBatch: 'NILE', eventIds: ['e2', 'e1'] })
    expect(r.others).toEqual(['f'])
    expect(r.otherCodes).toEqual([])
  })
  it('both have codes: the partner\'s count, the file\'s are named (S2703)', () => {
    const r = deskFor([d('f', 'c1', null, { codeBatch: 'OLD' }), d('p', null, 'p1', { codeBatch: 'NILE' })], 'p1', ['c1'], here)
    expect(r.desk?.codeBatch).toBe('NILE')
    expect(r.otherCodes).toEqual(['OLD'])
  })
  it('a file that left the partner does not take the partner\'s settings with it', () => {
    const both = [d('x', 'c1', 'p1', { codeBatch: 'NILE' })]
    expect(deskFor(both, 'p1', [], here).desk?.id).toBe('x')
    expect(deskFor(both, null, ['c1'], here).desk).toBeNull()
  })
  it('one file, one row', () => {
    const one = [d('f', 'c1', null, { target: 5 })]
    expect(deskFor(one, null, ['c1'], here)).toEqual({ desk: one[0], others: [], otherCodes: [] })
  })
})
