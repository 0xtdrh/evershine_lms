import { describe, expect, it } from 'vitest'
import { addMinutes, bandsOf, chooseScore, completeness, costing, isAnnouncement, minutesOf, missingOf, nextKey, nextSeasonStart, pieceAt, prepDates, runSheet, splitByBand, templateSchema, type Piece } from '@/lib/events/template-rules'

const P = (id: string, minutes: number, band: Piece['band'] = 'ALL'): Piece => ({ id, kind: 'ACTIVITY', title: { en: id, ar: id }, minutes, band, who: 'INSTRUCTOR', note: null })
const T = (over: object = {}) => templateSchema.parse({ kind: 'WORKSHOP', titleEn: 'Robot', titleAr: 'روبوت', ...over })

describe('event templates', () => {
  it('minutes and age copies', () => {
    const pieces = [P('a', 15), P('b', 30, '4-6'), P('c', 45, '7-10'), P('d', 10)]
    expect(minutesOf(pieces, '4-6')).toBe(55)
    expect(minutesOf(pieces, '7-10')).toBe(70)
    expect(bandsOf(pieces)).toEqual(['4-6', '7-10'])
    expect(bandsOf([P('a', 5)])).toEqual(['ALL'])
    expect(splitByBand([5, 8, 12, null], ['4-6', '7-10'])).toEqual({ '4-6': 1, '7-10': 3 })
  })

  it('the run sheet times each piece from the start; the piece running now', () => {
    const s = runSheet([P('a', 15), P('b', 50), P('c', 10)], '17:30')
    expect(s.map((r) => `${r.from}-${r.to}`)).toEqual(['17:30-17:45', '17:45-18:35', '18:35-18:45'])
    expect([pieceAt(s, -5), pieceAt(s, 0), pieceAt(s, 20), pieceAt(s, 75)]).toEqual([-1, 0, 1, 3])
    expect(addMinutes('23:50', 20)).toBe('00:10')
  })

  it('cost of a child, the suggested price (up to 5) and the fewest children not to lose', () => {
    const c = costing({ perChild: [{ name: 'kit', amount: 40 }], fixed: [{ name: 'hall', amount: 300 }], marginPct: 50 }, 10)
    expect(c).toMatchObject({ perChild: 40, fixed: 300, costPerChild: 70, suggested: 105, breakEven: 5 })
    expect(costing({ perChild: [{ name: 'kit', amount: 40 }], fixed: [], marginPct: 0 }, 10, 30).breakEven).toBeNull()
    expect(costing({ perChild: [], fixed: [], marginPct: 40 }, null, 0).suggested).toBe(0)
  })

  it('what is missing and how complete it is', () => {
    expect(missingOf(T())).toEqual(['summary', 'pieces', 'ages', 'price', 'safety', 'planB', 'prep', 'kit'])
    const full = T({ summaryAr: 'وصف', pieces: [P('a', 5), P('b', 5), P('c', 5)], ageFrom: 6, price: 100, safety: [{ en: 'x', ar: 'س' }], planB: [{ case: 'RAIN', action: { en: 'in', ar: 'جوه' } }], prep: [{ title: { en: 'a', ar: 'ا' }, daysBefore: 3 }], kit: [{ name: 'robot', qty: 5 }] })
    expect([missingOf(full), completeness(full), completeness(T())]).toEqual([[], 100, 0])
  })

  it('S1387: the template\'s own announcement is left to the marketing plan; other marketing work stays', () => {
    const p = (ar: string, role = 'MARKETING') => ({ role, title: { en: '', ar } })
    expect(isAnnouncement(p('الإعلان (بوست + واتساب)'))).toBe(true)
    expect(isAnnouncement(p('جهّز بانر القاعة'))).toBe(false)
    expect(isAnnouncement(p('الإعلان لأهالي المدرسة', 'SECRETARY'))).toBe(false)
  })
  it('preparation days before the event; a past one moves to today', () => {
    expect(prepDates([{ title: { en: 'a', ar: 'a' }, daysBefore: 7, role: 'MARKETING' }, { title: { en: 'b', ar: 'b' }, daysBefore: 1, role: 'MANAGER' }], '2027-01-10', '2027-01-05').map((p) => [p.due, p.late]))
      .toEqual([['2027-01-05', true], ['2027-01-09', false]])
  })

  it('the next start of a season', () => {
    expect(nextSeasonStart('RAMADAN', '2026-12-18')).toBe('2027-02-08')
    expect(nextSeasonStart('SUMMER', '2026-12-18')).toBe('2027-06-20')
    expect(nextSeasonStart('WINTER', '2026-12-18')).toBe('2026-12-20')
    expect(nextSeasonStart('ANY', '2026-12-18')).toBeNull()
  })

  it('«help me choose»: goal, age and budget, then its numbers', () => {
    const t = { goal: 'NEW_STUDENTS', ageFrom: 6, ageTo: 10, status: 'APPROVED', costPerChild: 60 }
    const s = { events: 2, rating: 4.5, joinedAfter: 3, came: 10 }
    expect(chooseScore(t, s, { age: 12 })).toBeNull()
    expect(chooseScore(t, s, { goal: 'NEW_STUDENTS', age: 8, budget: 100 })).toBeGreaterThan(chooseScore(t, s, { goal: 'INCOME', age: 8, budget: 50 })!)
  })

  it('a copy gets the next free key', () => {
    expect(nextKey('summer-camp', ['summer-camp', 'summer-camp-2'])).toBe('summer-camp-3')
    expect(nextKey('summer-camp-3', [])).toBe('summer-camp-2')
  })
})

describe('the ready templates (S1223)', async () => {
  const { READY_TEMPLATES } = await import('@/lib/events/ready-templates')
  it('every one is valid, with its own key, both languages and almost complete', () => {
    expect(READY_TEMPLATES.length).toBeGreaterThanOrEqual(24)
    const keys = READY_TEMPLATES.map((t) => t.key)
    expect(new Set(keys).size).toBe(keys.length)
    for (const t of READY_TEMPLATES) {
      const v = templateSchema.parse(t)
      expect(v.titleAr && v.titleEn && v.summaryAr && v.summaryEn, v.key).toBeTruthy()
      expect(v.pieces.every((p) => p.title.ar && p.title.en), v.key).toBe(true)
      expect(completeness(v), v.key).toBeGreaterThanOrEqual(85)
      expect(costing(v.costs, v.seats, v.price).price, v.key).toBeGreaterThanOrEqual(0)
    }
  })
})

describe('S1395: a template of several days', () => {
  it('makes the days in a row, the goals by day and the show on a camp\'s last day', async () => {
    const { templateDays } = await import('@/lib/events/template-rules')
    const d = templateDays('2027-01-30', '10:00', '13:00', { days: 3, kind: 'CAMP', dayGoals: [{ en: '', ar: 'سكراتش' }, { en: 'Robot', ar: '' }] })
    expect(d.map((x) => x.date)).toEqual(['2027-01-30', '2027-01-31', '2027-02-01'])
    expect(d.map((x) => x.isShow)).toEqual([false, false, true])
    expect(d[0].plan?.goal).toBe('سكراتش')
    expect(d[1].plan?.goal).toBe('Robot')
    expect(d[2].plan).toBeUndefined()
    expect(templateDays('2027-01-30', '10:00', '13:00', { days: 1, kind: 'CAMP', dayGoals: [] })).toEqual([{ date: '2027-01-30', start: '10:00', end: '13:00', isShow: false }])
    expect(templateDays('2027-01-30', '10:00', '13:00', { days: 2, kind: 'WORKSHOP', dayGoals: [] }).some((x) => x.isShow)).toBe(false)
  })
})
