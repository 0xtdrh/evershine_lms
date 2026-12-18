import { describe, expect, it } from 'vitest'
import {
  ageFits, ageOn, audienceFits, bookingOpen, code, eventInputSchema, familyMayCancel, normalizeTicket, pickPrice, placeChildren,
  placeFamily, seatsLeft, slugify, sortDays, teamPay, totalHours, type PriceLine,
} from '@/lib/events/rules'

const day = { date: '2027-01-10', start: '10:00', end: '13:00' }
const base = { kind: 'WORKSHOP', titleEn: 'Robots', titleAr: 'روبوتات', placeKind: 'BRANCH', campusId: 'c1', days: [day] }

describe('event input', () => {
  it('accepts a simple event and fills defaults', () => {
    const e = eventInputSchema.parse(base)
    expect(e.audience).toBe('ANYONE')
    expect(e.cancelHours).toBe(24)
    expect(e.photoRule).toBe('ASK')
  })
  it('needs a place, an address outside, and sane ages / days', () => {
    expect(eventInputSchema.safeParse({ ...base, campusId: null }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...base, placeKind: 'OUTSIDE', campusId: null }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...base, ageFrom: 10, ageTo: 6 }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...base, days: [day, day] }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...base, days: [{ ...day, end: '09:00' }] }).success).toBe(false)
  })
  it('a course / partner price needs its id, and adult-only prices are refused', () => {
    expect(eventInputSchema.safeParse({ ...base, prices: [{ group: 'COURSE', amount: 100 }] }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...base, prices: [{ who: 'ADULT', amount: 50 }] }).success).toBe(false)
    expect(eventInputSchema.safeParse({ ...base, prices: [{ amount: 100 }, { who: 'ADULT', amount: 50 }] }).success).toBe(true)
  })
})

describe('ages and days', () => {
  it('counts whole years', () => {
    expect(ageOn('2017-01-11', '2027-01-10')).toBe(9)
    expect(ageOn('2017-01-10', '2027-01-10')).toBe(10)
  })
  it('fits the range; unknown age only when there is no range', () => {
    expect(ageFits({ ageFrom: 6, ageTo: 10 }, 10)).toBe(true)
    expect(ageFits({ ageFrom: 6, ageTo: 10 }, 11)).toBe(false)
    expect(ageFits({}, null)).toBe(true)
    expect(ageFits({ ageFrom: 6 }, null)).toBe(false)
  })
  it('sorts days and counts hours', () => {
    expect(sortDays([{ date: '2027-01-11', start: '09:00' }, { date: '2027-01-10', start: '12:00' }])[0].date).toBe('2027-01-10')
    expect(totalHours([day, { start: '09:30', end: '11:00' }])).toBe(4.5)
  })
})

describe('prices (owner 18/12: child / adult × ours / partner / course / guest)', () => {
  const lines: PriceLine[] = [
    { id: 'any', who: 'CHILD', group: 'ANY', refId: null, amount: 300 },
    { id: 'ours', who: 'CHILD', group: 'OURS', refId: null, amount: 200 },
    { id: 'guest', who: 'CHILD', group: 'GUEST', refId: null, amount: 350 },
    { id: 'course', who: 'CHILD', group: 'COURSE', refId: 's1', amount: 150 },
    { id: 'partner', who: 'CHILD', group: 'PARTNER', refId: 'p1', amount: 250 },
    { id: 'adult', who: 'ADULT', group: 'ANY', refId: null, amount: 50 },
  ]
  const none = { ours: false, subjectIds: [], partnerIds: [] }
  it('the most specific line wins', () => {
    expect((pickPrice(lines, 'CHILD', { ours: true, subjectIds: ['s1'], partnerIds: [] }) as PriceLine).id).toBe('course')
    expect((pickPrice(lines, 'CHILD', { ...none, partnerIds: ['p1'] }) as PriceLine).id).toBe('partner')
    expect((pickPrice(lines, 'CHILD', { ...none, ours: true }) as PriceLine).id).toBe('ours')
    expect((pickPrice(lines, 'CHILD', none) as PriceLine).id).toBe('guest')
    expect((pickPrice(lines, 'ADULT', none) as PriceLine).id).toBe('adult')
  })
  it('cheaper on a tie; no lines = free; nothing fits = refused; adults free when no adult line', () => {
    expect((pickPrice([{ id: 'a', who: 'CHILD', group: 'ANY', refId: null, amount: 9 }, { id: 'b', who: 'CHILD', group: 'ANY', refId: null, amount: 5 }], 'CHILD', none) as PriceLine).id).toBe('b')
    expect(pickPrice([], 'CHILD', none)).toBe('FREE')
    expect(pickPrice([{ id: 'o', who: 'CHILD', group: 'OURS', refId: null, amount: 1 }], 'CHILD', none)).toBeNull()
    expect(pickPrice([{ id: 'o', who: 'CHILD', group: 'ANY', refId: null, amount: 1 }], 'ADULT', none)).toBe('FREE')
  })
})

describe('audience and seats', () => {
  it('audience', () => {
    expect(audienceFits('OURS', { ours: false, family: true })).toBe(false)
    expect(audienceFits('FAMILIES', { ours: false, family: true })).toBe(true)
    expect(audienceFits('ANYONE', { ours: false, family: false })).toBe(true)
  })
  it('seats and the waiting list; brothers and sisters stay together', () => {
    expect(seatsLeft(null, 50)).toBeNull()
    expect(seatsLeft(10, 12)).toBe(0)
    expect(placeChildren({ left: 2, want: 3, waitingList: true })).toEqual({ now: 2, waiting: 1, refused: 0 })
    expect(placeChildren({ left: 2, want: 3, waitingList: false })).toEqual({ now: 2, waiting: 0, refused: 1 })
    expect(placeFamily({ left: 1, want: 2, waitingList: true })).toBe('WAIT')
    expect(placeFamily({ left: 1, want: 2, waitingList: false })).toBe('FULL')
    expect(placeFamily({ left: null, want: 9, waitingList: false })).toBe('NOW')
  })
})

describe('times, pay, codes', () => {
  it('cancel window and booking open (Cairo time)', () => {
    expect(familyMayCancel(day, 24, new Date('2027-01-09T07:59:00Z'))).toBe(true) // 10:00 Cairo = 08:00Z, 24 h before
    expect(familyMayCancel(day, 24, new Date('2027-01-09T08:01:00Z'))).toBe(false)
    expect(bookingOpen({ status: 'PUBLISHED' }, day, new Date('2027-01-10T07:59:00Z'))).toBe(true)
    expect(bookingOpen({ status: 'PUBLISHED' }, day, new Date('2027-01-10T08:00:00Z'))).toBe(false)
    expect(bookingOpen({ status: 'DRAFT' }, day, new Date('2027-01-01T00:00:00Z'))).toBe(false)
  })
  it('team pay', () => {
    expect(teamPay({ payMode: 'FIXED', payAmount: 500 }, { hours: 3, days: 1, income: 0 })).toBe(500)
    expect(teamPay({ payMode: 'HOURLY', payAmount: 100 }, { hours: 4.5, days: 1, income: 0 })).toBe(450)
    expect(teamPay({ payMode: 'DAILY', payAmount: 200 }, { hours: 9, days: 3, income: 0 })).toBe(600)
    expect(teamPay({ payMode: 'PERCENT', payAmount: 10 }, { hours: 3, days: 1, income: 5000 })).toBe(500)
    expect(teamPay({ payMode: 'PERCENT', payAmount: 10 }, { hours: 3, days: 1, income: -100 })).toBe(0)
    expect(teamPay({ payMode: 'NONE', payAmount: 999 }, { hours: 3, days: 1, income: 9 })).toBe(0)
  })
  it('slugs and codes', () => {
    expect(slugify('Summer Camp 2027!', () => false)).toBe('summer-camp-2027')
    expect(slugify('معسكر', () => false)).toBe('event')
    const taken = new Set(['robots', 'robots-2'])
    expect(slugify('Robots', (s) => taken.has(s))).toBe('robots-3')
    expect(code(8)).toMatch(/^[A-Z2-9]{8}$/)
    expect(normalizeTicket(' ev-abcd2345 ')).toBe('ABCD2345')
    expect(normalizeTicket('https://x.test/t/ABCD2345')).toBe('ABCD2345')
    expect(normalizeTicket('ABC')).toBe('')
  })
})
