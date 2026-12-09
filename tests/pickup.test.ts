/** S638 pickup — pure rules (lib/pickup/rules.ts). */
import { describe, expect, it } from 'vitest'
import { ageYears, cleanPhone, isLate, mayWalkAlone, mergePickup, needsPickup, personSchema, pickupOnAt } from '@/lib/pickup/rules'

describe('who must be collected', () => {
  it('age counts the birthday', () => {
    expect(ageYears('2018-12-10', '2026-12-09')).toBe(7)
    expect(ageYears('2018-12-09', '2026-12-09')).toBe(8)
  })
  it('up to 8 always; older only alone when the family allowed it', () => {
    expect(needsPickup(8, 8, true)).toBe(true)
    expect(needsPickup(9, 8, false)).toBe(true)
    expect(needsPickup(9, 8, true)).toBe(false)
    expect(mayWalkAlone(8, 8)).toBe(false)
    expect(mayWalkAlone(9, 8)).toBe(true)
  })
  it('settings: the age changes, junk falls back, at most 4 people stays fixed', () => {
    expect(mergePickup({ maxAge: 10 }).maxAge).toBe(10)
    expect(mergePickup({ maxAge: 99 } as never)).toEqual({ on: true, maxAge: 8, alertMinutes: 20, maxPeople: 4, offPlaces: [] })
    expect(mergePickup({ maxPeople: 50 } as never).maxPeople).toBe(4)
  })
})

describe('per place (owner 9/12)', () => {
  it('a place switched off has no pickup; the company switch wins', () => {
    const s = mergePickup({ offPlaces: ['school-1xx'] })
    expect(pickupOnAt(s, 'school-1xx')).toBe(false)
    expect(pickupOnAt(s, 'branch-1xx')).toBe(true)
    expect(pickupOnAt({ ...s, on: false }, 'branch-1xx')).toBe(false)
  })
})

describe('people', () => {
  it('phones: Arabic digits, +20, spaces', () => {
    expect(cleanPhone('٠١٠١٢٣٤٥٦٧٨')).toBe('01012345678')
    expect(cleanPhone('+20 101 234 5678')).toBe('01012345678')
    expect(personSchema.safeParse({ name: 'خالته منى', relation: 'خالة', phone: '0101234567' }).success).toBe(false)
    expect(personSchema.safeParse({ name: 'خالته منى', relation: 'خالة', phone: '01012345678' }).success).toBe(true)
  })
})

describe('nobody came', () => {
  const ended = new Date('2026-12-09T15:00:00Z')
  it('alerts once after the minutes pass', () => {
    expect(isLate({ endedAt: ended, handedAt: null, alertedAt: null }, new Date('2026-12-09T15:19:00Z'), 20)).toBe(false)
    expect(isLate({ endedAt: ended, handedAt: null, alertedAt: null }, new Date('2026-12-09T15:20:00Z'), 20)).toBe(true)
    expect(isLate({ endedAt: ended, handedAt: null, alertedAt: ended }, new Date('2026-12-09T16:00:00Z'), 20)).toBe(false)
    expect(isLate({ endedAt: ended, handedAt: ended, alertedAt: null }, new Date('2026-12-09T16:00:00Z'), 20)).toBe(false)
  })
})
