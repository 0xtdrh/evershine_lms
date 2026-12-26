/** Events batch 5 — camps by day, smart tickets, private events, settings, weather, the account and the second date. */
import { describe, expect, it } from 'vitest'
import {
  accountOf, bestCut, birthdayPrice, cleanDays, cleanSpecial, compareBy, familyFits, hostBalance, kitOf, nextBirthday, onDay, perDay, picksDays, quoteFor,
  readForecast, secondDateDue, shiftDays, specialSchema, sumEvents, tripOf, volunteerHours, weatherAlerts, type ReportEvent, type UnitLine,
} from '@/lib/events/special-rules'

const line = (id: string, amount: number, unit: UnitLine['unit'] = 'ALL', packDays: number | null = null, more: Partial<UnitLine> = {}): UnitLine => ({ id, who: 'CHILD', group: 'ANY', refId: null, amount, unit, packDays, ...more })
const f = { ours: false, subjectIds: [], partnerIds: [] }
const camp = [line('all', 450), line('day', 120), line('pack', 200, 'PACK', 2)].map((l) => (l.id === 'day' ? { ...l, unit: 'DAY' as const } : l))

describe('a camp’s price', () => {
  it('takes the cheapest honest way to cover the chosen days', () => {
    expect(quoteFor(camp, 'CHILD', f, 1, 5)).toMatchObject({ amount: 120, unit: 'DAY' })
    expect(quoteFor(camp, 'CHILD', f, 2, 5)).toMatchObject({ amount: 200, unit: 'PACK' })
    expect(quoteFor(camp, 'CHILD', f, 3, 5)?.amount).toBe(320)
    expect(quoteFor(camp, 'CHILD', f, null, 5)).toMatchObject({ amount: 450, unit: 'ALL' })
    expect(quoteFor(camp, 'CHILD', f, 5, 5)?.amount).toBe(450)
  })
  it('never gives a chosen number of days that nothing written covers', () => {
    expect(quoteFor([line('all', 450)], 'CHILD', f, 2, 5)).toBeNull()
    expect(quoteFor([line('p', 200, 'PACK', 2)], 'CHILD', f, 3, 5)).toBeNull()
    expect(quoteFor([line('p', 200, 'PACK', 2)], 'CHILD', f, 4, 5)?.amount).toBe(400)
    expect(quoteFor(camp, 'CHILD', f, 0, 5)).toBeNull()
  })
  it('no prices = free; an adult without an adult line is free', () => {
    expect(quoteFor([], 'CHILD', f, 2, 5)).toMatchObject({ amount: 0, unit: 'FREE' })
    expect(quoteFor(camp, 'ADULT', f, null, 5)?.amount).toBe(0)
  })
  it('days are offered only in a long event with a price by day or pack', () => {
    expect(picksDays(camp, 5)).toBe(true)
    expect(picksDays(camp, 1)).toBe(false)
    expect(picksDays([line('all', 1)], 5)).toBe(false)
  })
})

describe('days and seats', () => {
  const days = ['2027-01-01', '2027-01-02', '2027-01-03']
  it('every day = the whole event; a strange day is refused', () => {
    expect(cleanDays([days[1], days[0], days[0]], days)).toEqual({ ok: true, days: [days[0], days[1]] })
    expect(cleanDays(days, days)).toEqual({ ok: true, days: null })
    expect(cleanDays([], days)).toEqual({ ok: true, days: null })
    expect(cleanDays(['2027-02-01'], days)).toEqual({ ok: false })
  })
  it('counts each day alone', () => {
    const taken = perDay(days, [{ days: null }, { days: [days[0]] }])
    expect(taken).toEqual({ [days[0]]: 2, [days[1]]: 1, [days[2]]: 1 })
    expect(familyFits(2, taken, [{ days: [days[1]] }])).toBe(true)
    expect(familyFits(2, taken, [{ days: [days[0]] }])).toBe(false)
    expect(familyFits(2, taken, [{ days: null }])).toBe(false)
    expect(familyFits(null, taken, [{ days: null }])).toBe(true)
    expect(onDay([days[1]], days[0])).toBe(false)
    expect(onDay(null, days[0])).toBe(true)
  })
})

describe('smart tickets: one offer, the biggest', () => {
  it('brothers: the dearest child pays all', () => {
    expect(bestCut([100, 200], [50], null, { siblingPct: 50 })).toMatchObject({ why: 'SIBLING', amounts: [50, 200, 50] })
    expect(bestCut([100], [], null, { siblingPct: 50 }).why).toBe('')
  })
  it('offers never add up', () => {
    expect(bestCut([100, 100], [], { pct: 10, why: 'EARLY' }, { siblingPct: 50 })).toMatchObject({ why: 'SIBLING', amounts: [100, 50] })
    expect(bestCut([100, 100], [], { pct: 40, why: 'FRIEND' }, { siblingPct: 50, groupMin: 2, groupPct: 10 })).toMatchObject({ why: 'FRIEND', amounts: [60, 60] })
    expect(bestCut([100, 100, 100], [], null, { groupMin: 3, groupPct: 20 })).toMatchObject({ why: 'GROUP', amounts: [80, 80, 80] })
  })
  it('a free event has no offer', () => expect(bestCut([0, 0], [], { pct: 50, why: 'EARLY' }, { siblingPct: 50 }).why).toBe(''))
})

describe('private events and settings', () => {
  it('a body’s balance', () => {
    expect(hostBalance(1000, [{ direction: 'IN', amount: 600 }, { direction: 'OUT', amount: 100 }])).toEqual({ paid: 500, left: 500 })
    expect(hostBalance(0, [{ direction: 'IN', amount: 400 }])).toEqual({ paid: 400, left: -400 })
  })
  it('a birthday’s price counts only the children over the package', () => {
    expect(birthdayPrice({ price: 2000, kids: 10 }, 13, 100)).toBe(2300)
    expect(birthdayPrice({ price: 2000, kids: 10 }, 4, 100)).toBe(2000)
  })
  it('the next birthday, also 29 February', () => {
    expect(nextBirthday('2016-03-05', '2026-12-20')).toBe('2027-03-05')
    expect(nextBirthday('2016-12-20', '2026-12-20')).toBe('2026-12-20')
    expect(nextBirthday('2016-02-29', '2026-12-20')).toBe('2027-03-01')
    expect(nextBirthday('2016-02-29', '2027-12-20')).toBe('2028-02-29')
  })
  it('one broken setting does not lose the others; a review link must be https', () => {
    const s = cleanSpecial({ secondAt: 3, googleUrl: 'http://x.y', volunteerAge: 15 })
    expect([s.secondAt, s.googleUrl, s.volunteerAge, s.birthday.on]).toEqual([3, null, 15, false])
    expect(specialSchema.safeParse({ googleUrl: 'javascript:alert(1)' }).success).toBe(false)
  })
  it('a trip asks for the yes unless it was switched off; a box only online', () => {
    expect(tripOf({ kind: 'TRIP', trip: null })?.permission).toBe(true)
    expect(tripOf({ kind: 'CAMP', trip: { permission: true } })).toBeNull()
    expect(kitOf({ placeKind: 'BRANCH', kit: { on: true, fee: 5 } })).toBeNull()
    expect(kitOf({ placeKind: 'ONLINE', kit: { on: true, fee: 5 } })?.fee).toBe(5)
  })
})

describe('weather', () => {
  it('reads the worst of the day hours and warns', () => {
    const row = (time: string, t: number, w: number, r = 0) => ({ time, data: { instant: { details: { air_temperature: t, wind_speed: w } }, next_1_hours: { details: { precipitation_amount: r } } } })
    const days = readForecast({ properties: { timeseries: [row('2027-01-01T03:00:00Z', 50, 50), row('2027-01-01T10:00:00Z', 39, 5), row('2027-01-01T12:00:00Z', 30, 12, 2)] } }, (d) => ({ date: d.toISOString().slice(0, 10), hour: d.getUTCHours() }))
    expect(days).toEqual([{ date: '2027-01-01', maxC: 39, windKmh: 43, rainMm: 2 }])
    expect(weatherAlerts(days[0], { on: true, heat: 38, wind: 40 })).toEqual(['HEAT', 'WIND', 'RAIN'])
    expect(readForecast('broken', () => ({ date: '', hour: 0 }))).toEqual([])
  })
})

describe('the account and the report', () => {
  it('a plan never hides as the truth, and the team is not counted twice', () => {
    expect(accountOf({ income: 1000, expenses: 0, team: 200, planned: 500, linked: 0, budget: 400 })).toMatchObject({ cost: 500, profit: 500, costFrom: 'PLANNED', over: true, left: -100 })
    expect(accountOf({ income: 1000, expenses: 300, team: 200, planned: 900, typed: 50, linked: 2, budget: null })).toMatchObject({ cost: 500, costFrom: 'REAL', over: false, left: null })
    expect(accountOf({ income: 0, expenses: 0, team: 200, planned: 0, typed: 100, linked: 0, budget: null })).toMatchObject({ cost: 200, costFrom: 'TYPED' })
  })
  const ev = (p: Partial<ReportEvent>): ReportEvent => ({ id: 'x', kind: 'CAMP', templateId: null, came: 10, booked: 12, income: 0, cost: 0, joined: 0, rating: null, ...p })
  it('the cost of a new student only when we lost money', () => {
    expect(sumEvents([ev({ cost: 500, income: 100, joined: 2, rating: 4 }), ev({ rating: 5 })])).toMatchObject({ perStudent: 200, rating: 4.5, events: 2 })
    expect(sumEvents([ev({ cost: 100, income: 500, joined: 2 })]).perStudent).toBeNull()
    expect(sumEvents([])).toMatchObject({ events: 0, rating: null, perStudent: null })
  })
  it('the kind that brings most students comes first', () => expect(compareBy([ev({ joined: 1 }), ev({ kind: 'TRIP', joined: 3 })], (r) => r.kind).map((x) => x.key)).toEqual(['TRIP', 'CAMP']))
})

describe('a second date', () => {
  it('is suggested once, when enough wait', () => {
    expect(secondDateDue({ status: 'PUBLISHED', waiting: 8, repeated: false }, 8)).toBe(true)
    expect(secondDateDue({ status: 'PUBLISHED', waiting: 8, repeated: true }, 8)).toBe(false)
    expect(secondDateDue({ status: 'DONE', waiting: 9, repeated: false }, 8)).toBe(false)
  })
  it('keeps the gaps between the days', () => expect(shiftDays([{ date: '2027-01-30' }, { date: '2027-01-28' }], '2027-02-10').map((d) => d.date)).toEqual(['2027-02-10', '2027-02-12']))
  it('hours in halves', () => expect([volunteerHours(3.3), volunteerHours(-1)]).toEqual([3.5, 0]))
})
