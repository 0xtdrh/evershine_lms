import { describe, expect, it } from 'vitest'
import { cleanLayer, DEFAULT_GO, fillGo, findChild, goFunnel, goIsOn, mergeGo, namesOf, nextStep, offerText, sendAtOf, untilOf, whoGets } from '@/lib/events/go-rules'

describe('continue in a group — settings layers', () => {
  it('company < branch < event, field by field; lists are replaced whole', () => {
    const s = mergeGo({ offer: { value: 20 } }, { offer: { validDays: 3 }, kinds: ['CAMP', 'WORKSHOP'] }, cleanLayer({ groups: { slug: 'robots' } }))
    expect(s.offer).toMatchObject({ kind: 'PERCENT', value: 20, validDays: 3 })
    expect(s.kinds).toEqual(['CAMP', 'WORKSHOP'])
    expect(s.groups.slug).toBe('robots')
    expect(s.reasons.length).toBe(DEFAULT_GO.reasons.length)
  })
  it('a bad field is dropped, the good ones kept', () => {
    expect(cleanLayer({ offer: { value: 'x', validDays: 5 }, nope: 1, who: { minDays: 0 } })).toEqual({ offer: { validDays: 5 } })
  })
  it('on by kind, the event switch wins', () => {
    expect(goIsOn(DEFAULT_GO, 'CAMP')).toBe(true)
    expect(goIsOn(DEFAULT_GO, 'WORKSHOP')).toBe(false)
    expect(goIsOn(DEFAULT_GO, 'WORKSHOP', true)).toBe(true)
    expect(goIsOn(DEFAULT_GO, 'CAMP', false)).toBe(false)
  })
})

describe('who gets it', () => {
  const kid = { daysCame: 3, age: 9, isStudent: false, fromSchool: false, hasFamily: true }
  it('a school child, a student, one day, the age and no family are skipped with why', () => {
    expect(whoGets(kid, DEFAULT_GO)).toEqual({ ok: true })
    expect(whoGets({ ...kid, fromSchool: true }, DEFAULT_GO)).toEqual({ ok: false, why: 'SCHOOL' })
    expect(whoGets({ ...kid, isStudent: true }, DEFAULT_GO)).toEqual({ ok: false, why: 'STUDENT' })
    expect(whoGets({ ...kid, isStudent: true }, mergeGo({ who: { students: 'OFFER' } }))).toEqual({ ok: true })
    expect(whoGets({ ...kid, daysCame: 1 }, DEFAULT_GO)).toEqual({ ok: false, why: 'DAYS' })
    expect(whoGets(kid, mergeGo({ who: { ageMax: 8 } }))).toEqual({ ok: false, why: 'AGE' })
    expect(whoGets({ ...kid, hasFamily: false }, DEFAULT_GO)).toEqual({ ok: false, why: 'NO_FAMILY' })
  })
})

describe('timing', () => {
  const now = new Date('2027-01-20T08:00:00Z')
  it('sent at the closing, or N days later at the hour (Cairo)', () => {
    expect(sendAtOf(DEFAULT_GO, '2027-01-20', now)).toBe(now)
    expect(sendAtOf(mergeGo({ send: { when: 'AFTER', afterDays: 1, hour: '10:00' } }), '2027-01-20', now).toISOString()).toBe('2027-01-21T08:00:00.000Z')
    expect(untilOf(DEFAULT_GO, '2027-01-20')).toBe('2027-01-26')
  })
  it('send → remind once after 3 days → end after the last day → call task', () => {
    const o = { status: 'OFFERED', sentAt: null as Date | null, sendAt: now, until: null as string | null, remindCount: 0, remindedAt: null as Date | null, crmAt: null as Date | null }
    expect(nextStep(o, DEFAULT_GO, now, '2027-01-20')).toBe('SEND')
    const sent = { ...o, sentAt: now, until: '2027-01-26' }
    expect(nextStep(sent, DEFAULT_GO, new Date(now.getTime() + 2 * 86_400_000), '2027-01-22')).toBe(null)
    expect(nextStep(sent, DEFAULT_GO, new Date(now.getTime() + 3 * 86_400_000), '2027-01-23')).toBe('REMIND')
    expect(nextStep({ ...sent, remindCount: 1 }, DEFAULT_GO, new Date(now.getTime() + 6 * 86_400_000), '2027-01-26')).toBe(null)
    expect(nextStep({ ...sent, remindCount: 1 }, DEFAULT_GO, new Date(now.getTime() + 7 * 86_400_000), '2027-01-27')).toBe('EXPIRE')
    expect(nextStep({ ...sent, status: 'EXPIRED' }, DEFAULT_GO, now, '2027-01-27')).toBe('CRM')
    expect(nextStep({ ...sent, status: 'EXPIRED' }, mergeGo({ crm: { on: false } }), now, '2027-01-27')).toBe(null)
    expect(nextStep({ ...sent, status: 'DECLINED' }, DEFAULT_GO, now, '2027-01-27')).toBe(null)
    expect(nextStep({ ...sent, remindCount: 0 }, mergeGo({ remind: { count: 0 } }), new Date(now.getTime() + 5 * 86_400_000), '2027-01-25')).toBe(null)
  })
})

describe('words and numbers', () => {
  it('the offer in words', () => {
    expect(offerText(DEFAULT_GO.offer, '2027-01-26', true)).toBe('خصم 15% على أول شهر لو حجزتوا لحد 26/01.')
    expect(offerText({ ...DEFAULT_GO.offer, kind: 'AMOUNT', value: 200, months: 'EVERY_CYCLE' }, '2027-01-26', true)).toContain('200 جنيه على كل شهر')
    expect(offerText({ ...DEFAULT_GO.offer, kind: 'NONE' }, null, true)).toBe('')
    expect(offerText({ ...DEFAULT_GO.offer, kind: 'TRIAL' }, null, true)).toContain('حصة تجريبية')
    expect(fillGo('{child} في «{event}» {x}', { child: 'أحمد', event: 'المعسكر' })).toBe('أحمد في «المعسكر» {x}')
    expect(namesOf(['أحمد', 'مريم'], true)).toBe('أحمد ومريم')
  })
  it('the funnel', () => {
    const r = (status: string, more: Partial<Parameters<typeof goFunnel>[0][number]> = {}) => ({ status, reason: null, sentAt: new Date(), openedAt: null, testedAt: null, bookedAt: null, paid: false, kept: null, ...more })
    const f = goFunnel([r('BOOKED', { openedAt: new Date(), paid: true, kept: true }), r('ELSEWHERE', { kept: false }), r('DECLINED', { reason: 'price' }), r('EXPIRED'), r('SKIPPED', { sentAt: null, reason: 'SCHOOL' })], 5)
    expect(f).toMatchObject({ came: 5, offered: 4, opened: 1, booked: 1, elsewhere: 1, continued: 2, paid: 1, rate: 40, kept: 1, keptKnown: 2, reasons: { price: 1 }, skipped: { SCHOOL: 1 } })
    expect(goFunnel([r('BOOKED', { queue: true }), r('BOOKED')], 2)).toMatchObject({ booked: 1, continued: 1, queued: 1, rate: 50 }) // the waiting list is not a group
  })
})

describe('continue in a group — the child of an offer inside the family', () => {
  const p = (key: string, firstName: string, memberId: string | null, studentId: string | null) => ({ key, firstName, memberId, studentId })
  it('a member who became a student is still the same child', () => {
    expect(findChild([p('s:9', 'Omar', '5', '9')], { personKey: 'm:5', studentId: null, childName: 'Omar Ali' })?.key).toBe('s:9')
  })
  it('a child added after the camp is found by the first name, never when two share it or the link is broken', () => {
    const r = { personKey: null, studentId: null, childName: 'omar Ali' }
    expect(findChild([p('m:1', 'Omar', '1', null), p('m:2', 'Sara', '2', null)], r)?.key).toBe('m:1')
    expect(findChild([p('m:1', 'Omar', '1', null), p('m:2', 'Omar', '2', null)], r)).toBeNull()
    expect(findChild([p('m:1', 'Omar', '1', null)], { ...r, personKey: 'm:7' })).toBeNull()
  })
})
