import { describe, expect, it } from 'vitest'
import { cleanFeatures, compareMaths, cycleBill, dutiesFor, featureText, freeSeats, levelPrice, levelRefund, offeredHere, packageSchema, TEMPLATES, upgradeDue } from '@/lib/family-packages/rules'
import { allowance, DEFAULT_MAKEUP, sortOptions, whyNot, type Option } from '@/lib/makeup/rules'

const w = { partnerId: 'p1', campusId: 'c1', subjectId: 's1', levelId: 'l1' }
const pk = (id: string, scopeType: string, scopeId: string | null = null, sortOrder = 0) => ({ id, scopeType, scopeId, sortOrder })

describe('family packages (S2735-S2746)', () => {
  it('the closest scope wins as a whole, never a mix', () => {
    const list = [pk('all', 'ALL'), pk('partners', 'PARTNERS'), pk('place', 'CAMPUS', 'c1'), pk('level', 'LEVEL', 'l1', 2), pk('level2', 'LEVEL', 'l1', 1), pk('other', 'LEVEL', 'l9')]
    expect(offeredHere(list, w).map((p) => p.id)).toEqual(['level2', 'level'])
    expect(offeredHere(list, { ...w, levelId: 'l2' }).map((p) => p.id)).toEqual(['place'])
    expect(offeredHere(list, { ...w, levelId: 'l2', campusId: 'c2', partnerId: null }).map((p) => p.id)).toEqual(['all'])
    expect(offeredHere([], w)).toEqual([])
  })
  it('the whole level at once: a discount, then nothing more is billed; a free seat pays nothing', () => {
    expect(levelPrice(1000, 3, 10)).toBe(2700)
    expect(levelPrice(1000, 1, 10)).toBeNull()
    expect(levelPrice(1000, 3, null)).toBeNull()
    const s = { plan: 'LEVEL', monthly: 1000, level: 2700, freeSeat: false }
    expect(cycleBill({ ...s, levelBilled: false }).amount).toBe(2700)
    expect(cycleBill({ ...s, levelBilled: true }).amount).toBe(0)
    expect(cycleBill({ ...s, plan: 'MONTH', levelBilled: false }).amount).toBe(1000)
    expect(cycleBill({ ...s, freeSeat: true, levelBilled: false }).amount).toBe(0)
  })
  it('stopping after paying the level counts what was taken at the full monthly price', () => {
    expect(levelRefund({ paid: 2700, monthly: 1000, sessionsPerMonth: 4, sessionsTaken: 6 })).toEqual({ used: 1500, back: 1200 })
    expect(levelRefund({ paid: 2700, monthly: 1000, sessionsPerMonth: 4, sessionsTaken: 12 }).back).toBe(0)
  })
  it('moving up now = the difference for what is left; free seats per N paying children', () => {
    expect(upgradeDue({ from: 800, to: 1200, left: 2, total: 4 })).toBe(200)
    expect(upgradeDue({ from: 1200, to: 800, left: 2, total: 4 })).toBe(0)
    expect([freeSeats(10, 9, 0), freeSeats(10, 20, 1), freeSeats(null, 50, 0)]).toEqual([0, 1, 0])
  })
  it('the comparison counts the cap of the package and the cost of its features', () => {
    const m = compareMaths({ monthly: 1000, months: 3, levelPct: 10, group: 10, instructorMonth: 1200, features: [{ key: 'MAX_GROUP', n: 6 }, { key: 'CALL', n: 1, per: 'MONTH', cost: 50 }] })
    expect(m).toMatchObject({ size: 6, extras: 50, instructor: 200, profit: 750, groupProfit: 4500, level: 2700, levelProfitMonth: 650 })
  })
  it('features become tasks: monthly, once a level, the end-of-level report only in the last month, own features by role', () => {
    const f = cleanFeatures([{ key: 'CALL', n: 2, per: 'LEVEL' }, { key: 'REPORT', per: 'LEVEL' }, { key: 'FREE', id: 'x', textAr: 'هدية', does: 'ONCE', role: 'SECRETARY' }, { key: 'FREE', id: 'y', textAr: 'كلام بس', does: 'TEXT' }])
    expect(dutiesFor(f, { groupId: 'g', levelId: 'l', lastMonth: false }).map((d) => `${d.featureKey}@${d.period}`)).toEqual(['CALL1@L:l', 'CALL2@L:l', 'FREE:x@O'])
    expect(dutiesFor(f, { groupId: 'g', levelId: 'l', lastMonth: true }).some((d) => d.featureKey === 'REPORT')).toBe(true)
  })
  it('broken or repeated stored features are left out; an own feature with a task needs a person', () => {
    expect(cleanFeatures([{ key: 'MAX_GROUP', n: 6 }, { key: 'MAX_GROUP', n: 9 }, { key: 'NOPE' }, null, { key: 'FREE', id: 'z', textAr: 'مهمة', does: 'MONTH' }])).toEqual([{ key: 'MAX_GROUP', n: 6 }])
    expect(cleanFeatures('x')).toEqual([])
  })
  it('the two drafts are valid, and a place package needs its place', () => {
    for (const t of TEMPLATES) expect(packageSchema.safeParse(t).success).toBe(true)
    expect(packageSchema.safeParse({ ...TEMPLATES[0], scopeType: 'CAMPUS' }).success).toBe(false)
    expect(packageSchema.safeParse({ ...TEMPLATES[0], monthly: -5 }).success).toBe(false)
  })
  it('Arabic numbers read well', () => {
    expect(featureText({ key: 'MAKEUP', n: 2, per: 'MONTH' }).ar).toContain('حصتين')
    expect(featureText({ key: 'MAKEUP', n: null, per: 'MONTH' }).ar).toContain('من غير حد')
  })
})

describe('makeup sessions (a05)', () => {
  const base = { settings: DEFAULT_MAKEUP, status: 'ABSENT', daysAgo: 3, booked: null, left: 1 as number | null }
  it('says why not', () => {
    expect(whyNot(base)).toBeNull()
    expect(whyNot({ ...base, status: 'EXCUSED' })).toBeNull()
    expect(whyNot({ ...base, status: 'PRESENT' })).toBe('NOT_MISSED')
    expect(whyNot({ ...base, status: null })).toBe('NOT_MISSED')
    expect(whyNot({ ...base, daysAgo: 31 })).toBe('OLD')
    expect(whyNot({ ...base, left: 0 })).toBe('NONE_LEFT')
    expect(whyNot({ ...base, left: null })).toBeNull()
    expect(whyNot({ ...base, booked: 'MISSED' })).toBe('BOOKED')
    expect(whyNot({ ...base, booked: 'CANCELLED' })).toBeNull()
    expect(whyNot({ ...base, settings: { ...DEFAULT_MAKEUP, on: false } })).toBe('OFF')
  })
  it('counts what is left', () => {
    expect(allowance({ count: 2, per: 'LEVEL' }, 3).left).toBe(0)
    expect(allowance({ count: null, per: 'MONTH' }, 9).left).toBeNull()
  })
  it('the same lesson first, then the soonest', () => {
    const o = (date: string, same: boolean) => ({ date, same, time: '16:00' }) as Option
    expect(sortOptions([o('2026-01-02', false), o('2026-01-09', true), o('2026-01-01', false)]).map((x) => x.date)).toEqual(['2026-01-09', '2026-01-01', '2026-01-02'])
  })
})
