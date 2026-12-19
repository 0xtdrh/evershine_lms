import { describe, expect, it } from 'vitest'
import {
  GUEST_DEFAULTS, believedPct, cleanGuestSettings, eventYield, giftFor, heatOf, isNight, nextDrop, pickGift, reminderDue, rewardNow, sameFirstName, settingsOf, shortName, type GiftLevel,
} from '@/lib/events/guest-rules'

const at = (d: number) => new Date(Date.UTC(2027, 0, 1) + d * 86_400_000)
const L = (id: string, o: Partial<GiftLevel> = {}): GiftLevel => ({ id, trackId: 't1', subjectId: 's1', order: 1, minAge: null, maxAge: null, sessions: [{ number: 1, blockId: `b-${id}` }], ...o })

describe('settings', () => {
  it('an event choice wins over the company, the rest stays', () => {
    const s = settingsOf(GUEST_DEFAULTS, { reward: false, gift: 'NONE' })
    expect(s).toMatchObject({ reward: false, gift: 'NONE', rewardPct: 20, on: true, skillIds: [] })
    expect(settingsOf(GUEST_DEFAULTS, null)).toMatchObject(GUEST_DEFAULTS)
    expect(settingsOf(GUEST_DEFAULTS, { rewardPct: 900 })).toMatchObject(GUEST_DEFAULTS)
  })
  it('a broken saved value falls back alone', () => {
    expect(cleanGuestSettings({ rewardPct: 900, linkDays: 30 })).toEqual({ ...GUEST_DEFAULTS, linkDays: 30 })
    expect(cleanGuestSettings('x')).toEqual(GUEST_DEFAULTS)
  })
})

describe('who gets a gift', () => {
  const base = { kind: 'GUEST' as const, wanted: 'PART' as const, hadGift: false, hasVideo: true }
  it('a guest once, never our own student, none without a video', () => {
    expect(giftFor(base)).toEqual({ gift: 'PART', why: null })
    expect(giftFor({ ...base, hadGift: true })).toEqual({ gift: 'NONE', why: 'HAD' })
    expect(giftFor({ ...base, kind: 'THANKS' }).gift).toBe('NONE')
    expect(giftFor({ ...base, hasVideo: false })).toEqual({ gift: 'NONE', why: 'NO_VIDEO' })
    expect(giftFor({ ...base, wanted: 'COURSE', hasVideo: false }).gift).toBe('COURSE')
  })
})

describe('which session is the gift', () => {
  const levels = [
    L('a1', { order: 1, minAge: 6, maxAge: 9, sessions: [{ number: 3, blockId: 'a1-3' }, { number: 1, blockId: 'a1-1' }] }),
    L('a2', { order: 2, minAge: 6, maxAge: 9, sessions: [] }),
    L('a3', { order: 3, minAge: 6, maxAge: 9 }),
    L('p1', { trackId: 't2', subjectId: 's2', order: 1, minAge: 10, maxAge: 15 }),
  ]
  it('by the age when nothing is known', () => {
    expect(pickGift(levels, { age: 7 })).toEqual({ levelId: 'a1', blockId: 'a1-1' })
    expect(pickGift(levels, { age: 12 })?.levelId).toBe('p1')
    expect(pickGift(levels, { age: 4 })).toBeNull()
  })
  it('the event course, then the track test, then the level test win in turn', () => {
    expect(pickGift(levels, { age: 7, subjectId: 's2' })?.levelId).toBe('p1')
    expect(pickGift(levels, { age: 7, subjectId: 's2', trackId: 't1' })?.levelId).toBe('a1')
    expect(pickGift(levels, { age: 7, trackId: 't1', levelId: 'a3' })?.levelId).toBe('a3')
  })
  it('a level with no video takes the nearest one before it', () => {
    expect(pickGift(levels, { age: 7, levelId: 'a2' })).toEqual({ levelId: 'a1', blockId: 'a1-1' })
    expect(pickGift([], { age: 7 })).toBeNull()
  })
})

describe('the discount that shrinks', () => {
  it('20 → 15 → 10 and stays', () => {
    expect([0, 6, 7, 14, 21, 90].map((d) => rewardNow(20, 5, at(0), at(d)))).toEqual([20, 20, 15, 10, 10, 10])
    expect(rewardNow(20, 0, at(0), at(60))).toBe(20)
    expect(rewardNow(null, 5, at(0), at(1))).toBeNull()
  })
  it('tells when it drops next', () => {
    expect(nextDrop(20, 5, at(0), at(1))).toEqual({ pct: 15, at: at(7) })
    expect(nextDrop(20, 5, at(0), at(8))).toEqual({ pct: 10, at: at(14) })
    expect(nextDrop(20, 5, at(0), at(30))).toBeNull()
    expect(nextDrop(20, 0, at(0), at(1))).toBeNull()
  })
})

describe('how much was watched', () => {
  const t0 = at(0)
  const after = (s: number) => new Date(t0.getTime() + s * 1000)
  it('never more than the time that passed (double speed)', () => {
    expect(believedPct({ claimed: 100, before: 0, startedAt: t0, now: after(1), durationSec: 600 })).toBe(2)
    expect(believedPct({ claimed: 95, before: 40, startedAt: t0, now: after(600), durationSec: 600 })).toBe(95)
    expect(believedPct({ claimed: 10, before: 40, startedAt: t0, now: after(600), durationSec: 600 })).toBe(40)
    expect(believedPct({ claimed: 100, before: 0, startedAt: null, now: after(600), durationSec: 600 })).toBe(0)
    expect(believedPct({ claimed: Number.NaN, before: 0, startedAt: t0, now: after(600), durationSec: 600 })).toBe(0)
  })
})

describe('the follow-up', () => {
  const f = { openedAt: null, giftStartAt: null, giftDoneAt: null, trialAt: null, callAt: null, followedAt: null, gift: 'PART', registered: false, readyAt: at(0) }
  it('hot = finished the gift or asked; a later call cools it, a newer ask heats it again', () => {
    expect(heatOf(f)).toBe('COLD')
    expect(heatOf({ ...f, openedAt: at(1) })).toBe('WARM')
    expect(heatOf({ ...f, openedAt: at(1), giftDoneAt: at(2) })).toBe('HOT')
    expect(heatOf({ ...f, giftDoneAt: at(2), followedAt: at(3) })).toBe('DONE')
    expect(heatOf({ ...f, giftDoneAt: at(2), followedAt: at(3), trialAt: at(4) })).toBe('HOT')
    expect(heatOf({ ...f, giftDoneAt: at(2), registered: true })).toBe('DONE')
  })
  it('one reminder, only when opened and the gift not started', () => {
    const o = { ...f, openedAt: at(1), remindedAt: null }
    expect(reminderDue(o, 2, at(2))).toBe(false)
    expect(reminderDue(o, 2, at(3))).toBe(true)
    expect(reminderDue({ ...o, remindedAt: at(3) }, 2, at(9))).toBe(false)
    expect(reminderDue({ ...o, giftStartAt: at(2) }, 2, at(9))).toBe(false)
    expect(reminderDue({ ...o, gift: 'NONE' }, 2, at(9))).toBe(false)
  })
})

describe('names and the report', () => {
  it('shows the first name and one letter', () => {
    expect(shortName('يوسف', 'محمود')).toBe('يوسف م.')
    expect(shortName('Youssef Ali')).toBe('Youssef A.')
    expect(shortName('يوسف')).toBe('يوسف')
  })
  it('matches the same first name written differently', () => {
    expect(sameFirstName('أحمد', 'احمد ')).toBe(true)
    expect(sameFirstName('Youssef Ali', 'youssef')).toBe(true)
    expect(sameFirstName('يوسف', 'يونس')).toBe(false)
    expect(sameFirstName('', '')).toBe(false)
  })
  it('counts what the event brought', () => {
    const r = { opened: true, started: false, done: false, registered: false, money: 0 }
    expect(eventYield([r, { ...r, started: true, done: true, registered: true, money: 900.5 }], 400)).toEqual({ guests: 2, opened: 2, started: 1, done: 1, registered: 1, money: 900.5, cost: 400, pct: 50 })
    expect(eventYield([], 0).pct).toBeNull()
  })
})

describe('night', () => {
  it('no message between 22:00 and 09:00 in Cairo, summer and winter', () => {
    expect(isNight(new Date('2026-12-19T19:59:00Z'))).toBe(false) // 21:59
    expect(isNight(new Date('2026-12-19T20:00:00Z'))).toBe(true) // 22:00
    expect(isNight(new Date('2026-12-19T22:30:00Z'))).toBe(true) // 00:30
    expect(isNight(new Date('2026-12-20T06:59:00Z'))).toBe(true) // 08:59
    expect(isNight(new Date('2026-12-20T07:00:00Z'))).toBe(false) // 09:00
    expect(isNight(new Date('2026-07-19T06:00:00Z'))).toBe(false) // 09:00 summer time
  })
})
