import { describe, expect, it } from 'vitest'
import { answersForStep, helpMeAllowed, helpMeSchema, offerOpen, resumeDue, stopsByMode, whoToOffer, type QueueEntry } from '@/lib/register/follow'
import { DEFAULT_ARTICLES } from '@/lib/support/faq-defaults'
import { mergeSettings } from '@/lib/register/settings'

const now = new Date('2026-12-07T12:00:00Z')
const ago = (h: number) => new Date(now.getTime() - h * 3_600_000)
const later = (h: number) => new Date(now.getTime() + h * 3_600_000)

describe('registration د6 — «help me choose»', () => {
  it('one call task a day per family', () => {
    expect(helpMeAllowed(null, now)).toBe(true)
    expect(helpMeAllowed(ago(5), now)).toBe(false)
    expect(helpMeAllowed(ago(24), now)).toBe(true)
  })
  it('steps 1–3 only, a short note', () => {
    expect(helpMeSchema.safeParse({ step: 2 }).success).toBe(true)
    expect(helpMeSchema.safeParse({ step: 4 }).success).toBe(false)
    expect(helpMeSchema.safeParse({ step: 1, note: 'x'.repeat(301) }).success).toBe(false)
  })
})

describe('registration د6 — S417 «finish your registration»', () => {
  const row = (p: Partial<Parameters<typeof resumeDue>[0]> = {}) => ({ guardianId: 'g1', finishedAt: null, remindedAt: null, stepAt: ago(25) as Date | null, createdAt: ago(30), ...p })
  it('a signed-in family that stopped a day ago, once, within a week', () => {
    expect(resumeDue(row(), now)).toBe(true)
    expect(resumeDue(row({ stepAt: ago(5) }), now)).toBe(false) // still fresh
    expect(resumeDue(row({ stepAt: null }), now)).toBe(false) // no step time = an old row
    expect(resumeDue(row({ remindedAt: ago(1) }), now)).toBe(false) // only once
    expect(resumeDue(row({ finishedAt: ago(2) }), now)).toBe(false)
    expect(resumeDue(row({ createdAt: ago(24 * 8) }), now)).toBe(false) // too old
    expect(resumeDue(row({ guardianId: null }), now)).toBe(false) // a visitor has no account to come back to
  })
})

describe('registration د6 — S421 the queue moves by itself', () => {
  const e = (id: string, h: number, p: Partial<QueueEntry> = {}): QueueEntry => ({ id, createdAt: ago(h), offeredAt: null, offerUntil: null, family: true, ...p })
  it('the first in line gets the free seat; two seats → the first two', () => {
    expect(whoToOffer([e('b', 2), e('a', 5)], 1, now)).toEqual(['a'])
    expect(whoToOffer([e('a', 5), e('b', 2), e('c', 1)], 2, now)).toEqual(['a', 'b'])
  })
  it('an open offer is skipped (its seat is already counted taken); an ended one never comes back', () => {
    expect(whoToOffer([e('a', 5, { offeredAt: ago(1), offerUntil: later(5) }), e('b', 2)], 1, now)).toEqual(['b'])
    expect(whoToOffer([e('a', 5, { offeredAt: ago(30), offerUntil: null }), e('b', 2)], 1, now)).toEqual(['b'])
  })
  it('no free seat → nobody; an entry the staff added stops the line (they decide)', () => {
    expect(whoToOffer([e('a', 5)], 0, now)).toEqual([])
    expect(whoToOffer([e('s', 9, { family: false }), e('a', 5)], 1, now)).toEqual([])
  })
  it('offer open until its time', () => {
    expect(offerOpen({ offerUntil: later(1) }, now)).toBe(true)
    expect(offerOpen({ offerUntil: ago(1) }, now)).toBe(false)
    expect(offerOpen({ offerUntil: null }, now)).toBe(false)
  })
  it('the offer hours setting: 1–72, default 24', () => {
    expect(mergeSettings(null).offerHours).toBe(24)
    expect(mergeSettings({ offerHours: 6 } as never).offerHours).toBe(6)
    expect(mergeSettings({ offerHours: 500 } as never).offerHours).toBe(24)
  })
})

describe('registration د6 — S422 where people stop', () => {
  it('per way in: reached, stopped at, came back after the reminder', () => {
    const r = (mode: string, step: number, finished?: Date | null, reminded?: Date | null) => ({ mode, step, finishedAt: finished ?? null, remindedAt: reminded ?? null })
    const s = stopsByMode([r('FAMILY', 1), r('FAMILY', 2), r('FAMILY', 2, null, ago(3)), r('FAMILY', 4, ago(1), ago(3)), r('STAFF', 3, ago(1))])
    expect(s.FAMILY).toEqual({ started: 4, step2: 3, step3: 1, done: 1, donePct: 25, stoppedAt: [1, 2, 0], reminded: 2, doneAfterReminder: 1 })
    expect(s.STAFF.done).toBe(1)
  })
})

describe('registration د6 — S435 ready answers beside each step', () => {
  it('two built-in answers per step, in Arabic and English', () => {
    const reg = DEFAULT_ARTICLES.filter((a) => a.category === 'REGISTER').map((a, i) => ({ ...a, id: `r${i}` }))
    for (const step of [1, 2, 3]) expect(answersForStep(reg, step)).toHaveLength(2)
  })
  it('a staff-added registration answer shows on every step; hidden ones never', () => {
    const rows = [
      { id: '1', key: 'REG1_AGE', category: 'REGISTER', questionEn: 'q', questionAr: 'q', answerEn: 'a', answerAr: 'a' },
      { id: '2', key: null, category: 'REGISTER', questionEn: 'q', questionAr: 'q', answerEn: 'a', answerAr: 'a' },
      { id: '3', key: null, category: 'REGISTER', isActive: false, questionEn: 'q', questionAr: 'q', answerEn: 'a', answerAr: 'a' },
      { id: '4', key: 'FORGOT_PASSWORD', category: 'ACCOUNT', questionEn: 'q', questionAr: 'q', answerEn: 'a', answerAr: 'a' },
    ]
    expect(answersForStep(rows, 1).map((a) => a.id)).toEqual(['1', '2'])
    expect(answersForStep(rows, 3).map((a) => a.id)).toEqual(['2'])
  })
})
