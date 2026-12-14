import { describe, expect, it } from 'vitest'
import { addWorkingHours, interest, nextStep, sourceName, stageOf, workOrder, type LeadState } from '@/lib/crm/journey'

const d = (s: string) => new Date(s)
const now = d('2026-12-01T12:00:00Z') // Tuesday 14:00 Cairo

describe('6-4 CRM — the journey, 🔥, the next step, working hours', () => {
  it('the journey follows real events and never goes back by itself', () => {
    expect(stageOf([])).toBe('KNOWN')
    expect(stageOf([{ kind: 'FORM', at: now }, { kind: 'GIFT_START', at: now }])).toBe('TRIED')
    expect(stageOf([{ kind: 'BOOKED', at: now }, { kind: 'GIFT_LESSON', at: now }])).toBe('BOOKED')
    expect(stageOf([{ kind: 'LEVEL_SET', at: now }, { kind: 'QUEUED', at: now }])).toBe('WAITING')
    expect(stageOf([{ kind: 'QUEUED', at: now }, { kind: 'PAID', at: now }])).toBe('JOINED') // a child of theirs waits for the next level
    expect(stageOf([{ kind: 'PAID', at: now }, { kind: 'MONTH_DONE', at: now }, { kind: 'RENEWED', at: now }])).toBe('CONTINUED')
  })
  it('🔥 grows with actions, caps repeated visits, fades by half in a week', () => {
    const fresh = interest([{ kind: 'FORM', at: now }, { kind: 'TEST_DONE', at: now }, { kind: 'BOOKED', at: now }], now)
    expect(fresh).toEqual({ score: 70, heat: 'HOT' })
    expect(interest([{ kind: 'FORM', at: now }, { kind: 'TEST_DONE', at: now }, { kind: 'BOOKED', at: now }], d('2026-12-08T12:00:00Z')).score).toBe(35)
    const visits = Array.from({ length: 20 }, () => ({ kind: 'VISIT' as const, at: now }))
    expect(interest(visits, now).score).toBe(20)
    expect(interest([], now).heat).toBe('COLD')
  })
  it('2 working hours: after closing it continues the next working morning; Friday is off', () => {
    expect(addWorkingHours(d('2026-12-01T08:00:00Z'), 2).toISOString()).toBe('2026-12-01T10:00:00.000Z') // Tue 10:00 → 12:00 Cairo
    expect(addWorkingHours(d('2026-12-01T17:00:00Z'), 2).toISOString()).toBe('2026-12-02T09:00:00.000Z') // Tue 19:00 → 1 h left → Wed 11:00
    expect(addWorkingHours(d('2026-12-03T17:30:00Z'), 2).toISOString()).toBe('2026-12-05T09:30:00.000Z') // Thu 19:30 → Fri off → Sat 11:30
  })
  it('the next step: call the new one (late after 2 working hours), remind to pay, send the code, not now', () => {
    const L = (o: Partial<LeadState> = {}): LeadState => ({ stage: 'KNOWN', heat: 'WARM', createdAt: d('2026-12-01T09:00:00Z'), firstContactAt: null, lastContactAt: null, notNowUntil: null, lost: false, giftDone: false, testDone: false, holdUntil: null, ...o })
    expect(nextStep(L(), d('2026-12-01T10:00:00Z')).key).toBe('CALL_NEW')
    expect(nextStep(L(), d('2026-12-01T12:00:00Z')).key).toBe('LATE_FIRST')
    expect(nextStep(L({ firstContactAt: now, stage: 'BOOKED', holdUntil: d('2026-12-01T20:00:00Z') }), now)).toMatchObject({ key: 'REMIND_PAY', urgent: true })
    expect(nextStep(L({ firstContactAt: now, stage: 'TRIED', giftDone: true }), now).key).toBe('SEND_CODE')
    expect(nextStep(L({ notNowUntil: d('2026-12-10T00:00:00Z') }), now).key).toBe('NONE')
    expect(nextStep(L({ notNowUntil: d('2026-11-30T00:00:00Z') }), now).key).toBe('FOLLOW_UP')
    expect(nextStep(L({ lost: true }), now).key).toBe('NONE')
  })
  it('work order: urgent, then hottest, then oldest; nothing-to-do left out', () => {
    const s = (key: string, urgent: boolean) => ({ key, en: '', ar: '', urgent, dueAt: null }) as never
    const rows = [
      { id: 'a', step: s('OFFER_TRIAL', false), score: 80, createdAt: d('2026-11-01') },
      { id: 'b', step: s('CALL_NEW', true), score: 10, createdAt: d('2026-11-20') },
      { id: 'c', step: s('NONE', false), score: 99, createdAt: d('2026-10-01') },
      { id: 'd', step: s('CALL_NEW', true), score: 10, createdAt: d('2026-11-10') },
    ]
    expect(workOrder(rows).map((r) => r.id)).toEqual(['d', 'b', 'a'])
  })
})

describe('where a customer came from, in plain words', () => {
  it('never shows a code on the screen', () => {
    expect(sourceName('REGISTER', true)).toBe('صفحة التسجيل')
    expect(sourceName('TEST:track-vsvp', true)).toBe('اختبار المسار أو المستوى')
    expect(sourceName('FORM:ask-us', false)).toBe('A form')
    expect(sourceName('GOOGLE', true)).toBe('جوجل')
    expect(sourceName('summer-flyer', true)).toBe('summer-flyer')
    expect(sourceName(null, true)).toBe('—')
  })
})
