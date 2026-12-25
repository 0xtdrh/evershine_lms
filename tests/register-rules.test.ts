import { describe, expect, it } from 'vitest'
import { branchHoldHours, commonGroup, dobFrom, nextSessionOf, rankCards, readyPick, registerSchema, topCards, type Card } from '@/lib/register/rules'

const card = (p: Partial<Card>): Card => ({
  key: p.key ?? Math.random().toString(36), slug: 'robots', title: { en: 'Robots', ar: 'روبوت' }, levelId: 'L1', levelName: 'L1', course: 'C', perMonth: true,
  mode: 'BRANCH', groupId: 'g', groupName: 'G', campusId: 'c1', campusName: 'Main', slots: [], startDate: null, nextSession: '2026-12-05', free: 3, full: false, price: 500, ...p,
})

describe('6-1-ب registration rules', () => {
  it('next session: the first weekday on or after today / the start day', () => {
    // 2026-12-01 is a Tuesday (2)
    expect(nextSessionOf([{ dayOfWeek: 4, time: '17:00' }], null, '2026-12-01')).toBe('2026-12-03')
    expect(nextSessionOf([{ dayOfWeek: 2, time: '17:00' }], null, '2026-12-01')).toBe('2026-12-01')
    expect(nextSessionOf([{ dayOfWeek: 2, time: '17:00' }], '2026-12-10', '2026-12-01')).toBe('2026-12-15')
    expect(nextSessionOf([], null, '2026-12-01')).toBeNull()
    // 12/12: today's session that already started is skipped
    expect(nextSessionOf([{ dayOfWeek: 2, time: '17:00' }], null, '2026-12-01', '17:30')).toBe('2026-12-08')
    expect(nextSessionOf([{ dayOfWeek: 2, time: '17:00' }], null, '2026-12-01', '16:59')).toBe('2026-12-01')
  })

  it('owner order: a seat first, then the chosen branch, branch > online > recorded, then the soonest', () => {
    const full = card({ key: 'full', full: true, free: 0, nextSession: '2026-12-02' })
    const late = card({ key: 'late', nextSession: '2026-12-20' })
    const soon = card({ key: 'soon', nextSession: '2026-12-04' })
    const online = card({ key: 'online', mode: 'ONLINE', nextSession: '2026-12-02' })
    const rec = card({ key: 'rec', mode: 'RECORDED', groupId: null, free: null, nextSession: null })
    expect(rankCards([full, rec, online, late, soon]).map((c) => c.key)).toEqual(['soon', 'late', 'online', 'rec', 'full'])
    const other = card({ key: 'other', campusId: 'c2', nextSession: '2026-12-02' })
    expect(rankCards([other, late], { campusId: 'c1' }).map((c) => c.key)).toEqual(['late', 'other'])
  })

  it('3 cards: different courses first; only the waiting list when nothing has a seat', () => {
    const a1 = card({ key: 'a1', slug: 'a' }), a2 = card({ key: 'a2', slug: 'a' }), b1 = card({ key: 'b1', slug: 'b' })
    expect(topCards([a1, a2, b1]).map((c) => c.key)).toEqual(['a1', 'b1', 'a2'])
    const w = card({ key: 'w', waiting: true, full: true, free: 0 })
    expect(topCards([w]).map((c) => c.key)).toEqual(['w'])
    // a full group is never a ready card (seen 6/12: full groups were offered and picked)
    const f1 = card({ key: 'f1', full: true, free: 0 }), f2 = card({ key: 'f2', slug: 'b', full: true, free: 0 })
    expect(topCards([f1, f2, { ...f1, key: 'fw', waiting: true }]).map((c) => c.key)).toEqual(['fw'])
    expect(topCards([f1, b1]).map((c) => c.key)).toEqual(['b1'])
  })

  it('S2549: a course with no ages written comes last and is never picked for the family (a girl of 6 got her brother’s group of 15)', () => {
    const career = card({ key: 'career', slug: 'career', ageUnknown: true, nextSession: '2026-12-02' }), kids = card({ key: 'kids', slug: 'kids' })
    expect(topCards([career, kids]).map((c) => c.key)).toEqual(['kids', 'career'])
    expect(readyPick([kids, career])?.key).toBe('kids')
    expect(readyPick([career])).toBeNull()
    expect(readyPick([career], true)?.key).toBe('career') // the family opened this course itself
    expect(readyPick([])).toBeNull()
    expect(commonGroup([[career], [career]])).toBeNull()
  })

  it('brothers and sisters: the same group only when it has seats for all', () => {
    const g1 = card({ groupId: 'g1', free: 2 }), g2 = card({ groupId: 'g2', free: 1 })
    expect(commonGroup([[g1, g2], [card({ groupId: 'g1' }), card({ groupId: 'g2' })]])?.groupId).toBe('g1')
    expect(commonGroup([[g2], [card({ groupId: 'g2' })]])).toBeNull()
    expect(commonGroup([[g1]])).toBeNull()
  })

  it('pay at the branch: 48 WORKING hours (Friday off) is more than 48 plain hours', () => {
    const tue10 = new Date('2026-12-01T08:00:00Z') // Tuesday 10:00 Cairo
    expect(branchHoldHours(tue10)).toBeGreaterThan(48)
    expect(branchHoldHours(tue10, 10)).toBe(10)
  })

  it('date of birth from 3 pickers: real days only', () => {
    expect(dobFrom(29, 2, 2020)).toBe('2020-02-29')
    expect(dobFrom(31, 4, 2020)).toBeNull()
    expect(dobFrom(0, 1, 2020)).toBeNull()
  })

  it('S1106: a child may be One-to-One instead of a course (not both; an index that exists)', () => {
    const base = { children: [{ firstName: 'Ali', dob: '2017-05-01', gender: 'MALE' }, { firstName: 'Mona', dob: '2015-05-01', gender: 'FEMALE' }], agree: true }
    expect(registerSchema.safeParse({ ...base, choices: [{ child: 0, slug: 'x', mode: 'BRANCH' }], oneToOne: [1] }).success).toBe(true)
    expect(registerSchema.safeParse({ ...base, choices: [], oneToOne: [0, 1] }).success).toBe(true)
    expect(registerSchema.safeParse({ ...base, choices: [{ child: 0, slug: 'x', mode: 'BRANCH' }], oneToOne: [0, 1] }).success).toBe(false)
    expect(registerSchema.safeParse({ ...base, choices: [], oneToOne: [0, 4] }).success).toBe(false)
    expect(registerSchema.safeParse({ ...base, choices: [] }).success).toBe(false)
  })

  it('every child needs a course; the box must be ticked', () => {
    const base = { children: [{ firstName: 'Ali', dob: '2017-05-01', gender: 'MALE' }, { firstName: 'Mona', dob: '2015-05-01', gender: 'FEMALE' }], agree: true }
    expect(registerSchema.safeParse({ ...base, choices: [{ child: 0, slug: 'x', mode: 'BRANCH' }] }).success).toBe(false)
    expect(registerSchema.safeParse({ ...base, choices: [{ child: 0, slug: 'x', mode: 'BRANCH' }, { child: 1, slug: 'x', mode: 'ONLINE' }] }).success).toBe(true)
    expect(registerSchema.safeParse({ ...base, agree: false, choices: [{ child: 0, slug: 'x', mode: 'BRANCH' }, { child: 1, slug: 'x', mode: 'ONLINE' }] }).success).toBe(false)
  })
})

import { DEFAULT_TEXTS, fillText, mergeSettings } from '@/lib/register/settings'
describe('6-1-ب editable sentences', () => {
  it('{hours} follows the number; an empty sentence falls back to the original; bad hours → 48', () => {
    const s = mergeSettings({ holdWorkingHours: 24, texts: { donePay: { en: '', ar: 'ادفع خلال {hours} ساعة عمل' } } as never })
    expect(fillText(s.texts.donePay.ar, s.holdWorkingHours)).toBe('ادفع خلال 24 ساعة عمل')
    expect(s.texts.donePay.en).toBe(DEFAULT_TEXTS.donePay.en)
    expect(mergeSettings({ holdWorkingHours: 0 } as never).holdWorkingHours).toBe(48)
    expect(DEFAULT_TEXTS.payTitle.ar).toContain('ساعة عمل')
  })
})

import { followUpDue, funnelCounts } from '@/lib/register/funnel'
describe('6-8 registration funnel', () => {
  it('counts who reached each step; finished counts as all steps', () => {
    const d = new Date()
    expect(funnelCounts([{ step: 1, finishedAt: null }, { step: 2, finishedAt: null }, { step: 3, finishedAt: null }, { step: 4, finishedAt: d }])).toEqual({ started: 4, step2: 3, step3: 2, done: 1, donePct: 25 })
  })
  it('follow up a stopped visitor with a mobile after an hour, within a week, once', () => {
    const now = new Date('2026-12-02T12:00:00Z')
    const r = { phone: '01012345678', finishedAt: null, followedAt: null, updatedAt: new Date('2026-12-02T10:00:00Z'), createdAt: new Date('2026-12-02T10:00:00Z') }
    expect(followUpDue(r, now)).toBe(true)
    expect(followUpDue({ ...r, updatedAt: new Date('2026-12-02T11:30:00Z') }, now)).toBe(false)
    expect(followUpDue({ ...r, phone: null }, now)).toBe(false)
    expect(followUpDue({ ...r, followedAt: now }, now)).toBe(false)
    expect(followUpDue({ ...r, createdAt: new Date('2026-11-20T10:00:00Z') }, now)).toBe(false)
  })
})
