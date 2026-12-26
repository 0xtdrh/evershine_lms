import { describe, expect, it } from 'vitest'
import { advancePart, coverOf, creditCheck, dealLines, dealSchema, hireMaths, settlement, sum, whyDifferent, type Facts, type Piece } from '@/lib/payroll/rules'

const facts = (sessions = 0, students = 0, collected = 0): Facts => ({ sessions: async () => sessions, students: async () => ({ count: students, names: [] }), collected: async () => collected })
const p = (v: Partial<Piece> & { type: Piece['type'] }): Piece => ({ id: v.type, amount: 0, pct: null, label: null, metric: null, target: null, placeIds: [], partnerId: null, ...v })
const deal = (fromDate: string, toDate: string | null, ...pieces: Piece[]) => ({ fromDate, toDate, pieces })

describe('pay deals (S2680)', () => {
  it('the example of the design: fixed + 4 sessions × 150 + 3 students × 200', async () => {
    const lines = await dealLines([deal('2026-01-01', null, p({ type: 'FIXED', amount: 3000 }), p({ type: 'SESSION', amount: 150 }), p({ type: 'STUDENT', amount: 200 }))], '2026-12', facts(4, 3))
    expect(lines.map((l) => l.amount)).toEqual([3000, 600, 600])
    expect(sum(lines)).toBe(4200)
  })
  it('first and last month by days; a change in the middle: each part at its own price', async () => {
    expect(coverOf({ fromDate: '2026-12-17', toDate: null }, '2026-12')).toEqual({ from: '2026-12-17', to: '2026-12-31', days: 15, of: 31 })
    expect(coverOf({ fromDate: '2026-12-17', toDate: null }, '2026-11')).toBeNull()
    const two = await dealLines([deal('2026-01-01', '2026-11-15', p({ type: 'FIXED', amount: 3000 })), deal('2026-11-16', null, p({ type: 'FIXED', amount: 6000 }))], '2026-11', facts())
    expect(sum(two)).toBe(4500)
  })
  it('a goal is all or nothing; a share never goes below zero', async () => {
    const d = [deal('2026-01-01', null, p({ type: 'TARGET', amount: 500, metric: 'STUDENTS', target: 5 }), p({ type: 'PERCENT', pct: 10, placeIds: ['a'] }))]
    expect(sum(await dealLines(d, '2026-12', facts(0, 4, -200)))).toBe(0)
    expect(sum(await dealLines(d, '2026-12', facts(0, 5, 2000)))).toBe(700)
  })
  it('an unfinished or impossible deal is refused', () => {
    const ok = { userId: 'u', fromDate: '2026-12-01', pieces: [{ id: 'a', type: 'FIXED', amount: 100 }] }
    expect(dealSchema.safeParse(ok).success).toBe(true)
    for (const bad of [{ ...ok, pieces: [] }, { ...ok, fromDate: '2026-02-31' }, { ...ok, toDate: '2026-11-01' }, { ...ok, pieces: [{ id: 'a', type: 'FIXED', amount: 0 }] }, { ...ok, pieces: [{ id: 'a', type: 'PERCENT', pct: 5 }] }, { ...ok, pieces: [{ id: 'a', type: 'TARGET', amount: 5 }] }, { ...ok, pieces: [ok.pieces[0], ok.pieces[0]] }]) expect(dealSchema.safeParse(bad).success).toBe(false)
  })
})

describe('the sheet (S2725)', () => {
  it('an advance in equal parts, never more than what is left or earned; a leaver pays the rest', () => {
    const a = { amount: 1000, months: 3, startYm: '2026-12', paid: 0 }
    expect([advancePart(a, '2026-11', 5000, false), advancePart(a, '2026-12', 5000, false), advancePart({ ...a, paid: 668 }, '2027-02', 5000, false), advancePart({ ...a, paid: 1000 }, '2027-03', 5000, false)]).toEqual([0, 334, 332, 0])
    expect(advancePart(a, '2026-12', 200, false)).toBe(200)
    expect(advancePart(a, '2026-12', -50, false)).toBe(0)
    expect(advancePart(a, '2026-11', 5000, true)).toBe(1000)
  })
  it('a refunded student after the month was paid: one settlement line, never twice', () => {
    expect(settlement(4000, 4200, 0)).toBe(-200)
    expect(settlement(4000, 4200, -200)).toBe(0)
    expect(settlement(4000.4, 4000, 0)).toBe(0)
  })
  it('says why this month is different', () => {
    const l = (key: string, amount: number, n?: number) => ({ key, en: key, ar: key, amount, n })
    const w = whyDifferent([l('FIXED:', 4000), l('STUDENT:', 600, 3)], [l('FIXED:', 4000), l('ALLOWANCE:x', 100)])
    expect(w.map((x) => x.diff)).toEqual([600, -100])
    expect(w[0].ar).toContain('0 ← 3')
    expect(whyDifferent([l('FIXED:', 4000)], [l('FIXED:', 4000)])).toEqual([])
  })
  it('a doubtful new student waits for a person', () => {
    expect(creditCheck({ sameChild: false, ownPhone: false, returning: false })).toBeNull()
    expect(creditCheck({ sameChild: true, ownPhone: true, returning: false })).toBe('OWN_PHONE')
    expect(creditCheck({ sameChild: false, ownPhone: false, returning: true })).toBe('RETURNING')
  })
  it('the calculator: 4,000 fixed is covered by 9 students at 450 each (S2729)', () => {
    const v = { fixed: 4000, sessions: 0, perSession: 0, students: 0, perStudent: 0, allowance: 0, pct: 0, collected: 0, marginPerStudent: 450 }
    expect(hireMaths(v)).toMatchObject({ cost: 4000, year: 48000, cover: 9 })
    expect(hireMaths({ ...v, marginPerStudent: 0 }).cover).toBeNull()
  })
})
