/** Partners «packages» batch (S580): the pure maths of a package — lines, discounts by rules, floor, profit, schedule. */
import { describe, expect, it } from 'vitest'
import {
  buildSchedule, bundlePct, cleanDiscountRules, cleanLine, computePackage, DEFAULT_DISCOUNT_RULES, lineSessions, lineTotal, packageEditable, packageSendable,
  amountText, renewLines, SEED_ITEMS, TEMPLATES, upgradeDifference, type PackageLine,
} from '@/lib/packages/rules'

const line = (over: Partial<PackageLine> = {}): PackageLine => ({ itemId: null, name: 'Core', nameAr: null, kind: 'PROGRAMME', unit: 'PER_CLASS_MONTH', qty: 4, periods: 4, unitPrice: 1000, minPrice: 800, unitCost: 500, sessions: 4, shape: 'IN_DAY', ...over })
const none = { fullYear: false, early: false, extra: 0 }

describe('a package line', () => {
  it('total = quantity × periods × price', () => expect(lineTotal(line())).toBe(16000))
  it('a unit without periods ignores them', () => {
    expect(cleanLine({ name: 'Kit', unit: 'PER_PIECE', qty: 5, periods: 9, unitPrice: 300 })).toMatchObject({ qty: 5, periods: 1, kind: 'ADDON' })
  })
  it('bad input: no name / unknown unit dropped, numbers clamped, minus money = 0', () => {
    expect(cleanLine({ name: 'x', unit: 'FIXED' })).toBeNull()
    expect(cleanLine({ name: 'Good', unit: 'WEEKLY' })).toBeNull()
    expect(cleanLine({ name: 'Good', unit: 'FIXED', qty: -4, unitPrice: -50, unitCost: 'abc' })).toMatchObject({ qty: 1, unitPrice: 0, unitCost: 0 })
  })
  it('sessions for the instructors: by the unit', () => {
    expect(lineSessions(line())).toBe(64)
    expect(lineSessions(line({ unit: 'PER_SESSION', qty: 6, periods: 1, sessions: null }))).toBe(6)
    expect(lineSessions(line({ unit: 'PER_STUDENT_MONTH', qty: 20, periods: 4 }))).toBe(16)
    expect(lineSessions(line({ kind: 'ADDON' }))).toBe(0)
  })
})

describe('discounts by clear rules', () => {
  it('the more pieces, the bigger the package discount', () => {
    expect([1, 2, 3, 4, 5, 9].map((n) => bundlePct(DEFAULT_DISCOUNT_RULES, n))).toEqual([0, 0, 5, 5, 10, 10])
  })
  it('one piece, nothing chosen: no discount', () => {
    const m = computePackage([line()], DEFAULT_DISCOUNT_RULES, none)
    expect(m).toMatchObject({ subtotal: 16000, discount: 0, total: 16000, cost: 8000, profit: 8000, marginPct: 50, belowFloor: false, floor: 12800, sessions: 64 })
  })
  it('discounts apply one after the other on what is left', () => {
    const lines = [line(), line({ name: 'Labs' }), line({ name: 'Show', kind: 'ADDON', unit: 'FIXED', qty: 1, periods: 1, unitPrice: 2000, minPrice: 0, unitCost: 500, sessions: null })]
    const m = computePackage(lines, DEFAULT_DISCOUNT_RULES, { fullYear: true, early: true, extra: 100 })
    // 34000 → −5% = 32300 → −5% = 30685 → −3% = 29764.45 → −100 = 29664.45
    expect(m.subtotal).toBe(34000)
    expect(m.discounts.map((d) => d.amount)).toEqual([1700, 1615, 920.55, 100])
    expect(m.total).toBe(29664.45)
    expect(m.discount).toBe(4335.55)
  })
  it('below the catalog floor is flagged (a manager must approve)', () => {
    const m = computePackage([line()], DEFAULT_DISCOUNT_RULES, { ...none, extra: 4000 })
    expect(m.total).toBe(12000)
    expect(m.belowFloor).toBe(true)
  })
  it('an extra discount never goes below zero', () => {
    expect(computePackage([line()], DEFAULT_DISCOUNT_RULES, { ...none, extra: 99_999_999 }).total).toBe(0)
  })
  it('rules from the settings are cleaned', () => {
    expect(cleanDiscountRules({ bundle: [{ from: 1, pct: 50 }, { from: 4, pct: 200 }, { from: 2, pct: 3 }], fullYearPct: -5 })).toEqual({ bundle: [{ from: 2, pct: 3 }, { from: 4, pct: 60 }], fullYearPct: 0, earlyPct: 3 })
    expect(cleanDiscountRules(null)).toEqual(DEFAULT_DISCOUNT_RULES)
  })
})

describe('payment schedule', () => {
  it('50 / 50', () => {
    const r = buildSchedule(16000, [{ pct: 50, dueDate: '2027-02-01' }, { pct: 50, dueDate: '2027-04-01' }])
    expect(r).toEqual({ ok: true, rows: [{ pct: 50, dueDate: '2027-02-01', amount: 8000 }, { pct: 50, dueDate: '2027-04-01', amount: 8000 }] })
  })
  it('the last instalment takes the piastres: the parts always add up to the total', () => {
    const r = buildSchedule(1000.01, [{ pct: 33.33, dueDate: '2027-01-01' }, { pct: 33.33, dueDate: '2027-02-01' }, { pct: 33.34, dueDate: '2027-03-01' }])
    expect(r.ok).toBe(true)
    if (r.ok) expect(Math.round(r.rows.reduce((s, x) => s + x.amount, 0) * 100) / 100).toBe(1000.01)
  })
  it('refused: not 100%, a bad date, dates going back, nothing', () => {
    expect(buildSchedule(100, [{ pct: 50, dueDate: '2027-01-01' }])).toEqual({ ok: false, why: 'NOT_100' })
    expect(buildSchedule(100, [{ pct: 100, dueDate: '2027-13-01' }])).toEqual({ ok: false, why: 'BAD_DATE' })
    expect(buildSchedule(100, [{ pct: 50, dueDate: '2027-03-01' }, { pct: 50, dueDate: '2027-01-01' }])).toEqual({ ok: false, why: 'ORDER' })
    expect(buildSchedule(100, [])).toEqual({ ok: false, why: 'EMPTY' })
  })
})

describe('life of a package', () => {
  it('only a draft is edited; an accepted package is locked', () => {
    expect(['DRAFT', 'NEEDS_OK', 'SENT', 'ACCEPTED', 'REPLACED'].map(packageEditable)).toEqual([true, true, false, false, false])
  })
  it('below the floor is not sent before the manager approves', () => {
    expect(packageSendable('DRAFT', false, false)).toBe(true)
    expect(packageSendable('NEEDS_OK', true, false)).toBe(false)
    expect(packageSendable('NEEDS_OK', true, true)).toBe(true)
    expect(packageSendable('ACCEPTED', false, false)).toBe(false)
  })
  it('renewal raises every price by the agreed percent', () => {
    expect(renewLines([line()], 10)[0]).toMatchObject({ unitPrice: 1100, minPrice: 800, unitCost: 500 })
    expect(renewLines([line()], -20)[0].unitPrice).toBe(1000)
  })
  it('an upgrade pays the difference, never less than zero', () => {
    expect(upgradeDifference(16000, 22500.5)).toBe(6500.5)
    expect(upgradeDifference(16000, 9000)).toBe(0)
  })
})

describe('ready templates', () => {
  it('every template line is a seeded catalog piece', () => {
    const keys = new Set(SEED_ITEMS.map((i) => i.key))
    for (const t of TEMPLATES) for (const l of t.lines) expect(keys.has(l.key), `${t.key}: ${l.key}`).toBe(true)
    expect(new Set(SEED_ITEMS.map((i) => i.key)).size).toBe(SEED_ITEMS.length)
  })
})

describe('amountText: how much of an item, in words', () => {
  it('counts the quantity and the months in Arabic; a fixed item happens once', () => {
    expect(amountText({ unit: 'FIXED', qty: 1, periods: 1 }).ar).toBe('مرة واحدة')
    expect(amountText({ unit: 'PER_CLASS_MONTH', qty: 4, periods: 4 }).ar).toContain('4 شهور')
  })
})
