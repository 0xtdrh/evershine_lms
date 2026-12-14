import { describe, expect, it } from 'vitest'
import { activeConsequences, daysUntil, dueAfterLock, givenBack, lockOutcome, lockSpares, lockState, lockedSpans, lockingCharges, periodEnd, periodKey, resolveFee, type FeeRuleLite, type FeeTypeLite } from '@/lib/fees-extra/rules'

const platform: FeeTypeLite = { amount: 100, frequency: 'MONTHLY', defaultMode: 'REQUIRED', onUnpaid: 'LOCK_LMS' }

describe('extra fees + platform fee (FIN-2)', () => {
  it('required for everyone except a branch / a student; the most specific rule wins', () => {
    const rules: FeeRuleLite[] = [
      { scopeType: 'CAMPUS', scopeId: 'partner-school', mode: 'EXEMPT', amount: null, frequency: null, onUnpaid: null },
      { scopeType: 'STUDENT', scopeId: 's-vip', mode: 'REQUIRED', amount: 50, frequency: null, onUnpaid: 'REMIND' },
      { scopeType: 'LEVEL', scopeId: 'kids-1', mode: 'REQUIRED', amount: null, frequency: 'PER_LEVEL', onUnpaid: null },
    ]
    expect(resolveFee(platform, rules, { CAMPUS: 'kawther' })).toMatchObject({ mode: 'REQUIRED', amount: 100, from: 'DEFAULT' })
    expect(resolveFee(platform, rules, { CAMPUS: 'partner-school' })).toMatchObject({ mode: 'EXEMPT', from: 'CAMPUS' })
    // the student rule beats the place exemption
    expect(resolveFee(platform, rules, { CAMPUS: 'partner-school', STUDENT: 's-vip' })).toMatchObject({ mode: 'REQUIRED', amount: 50, onUnpaid: 'REMIND', from: 'STUDENT' })
    // a level rule changes only what it sets (frequency), the rest comes from the fee
    expect(resolveFee(platform, rules, { LEVEL: 'kids-1', CAMPUS: 'kawther' })).toMatchObject({ mode: 'REQUIRED', amount: 100, frequency: 'PER_LEVEL', onUnpaid: 'LOCK_LMS', from: 'LEVEL' })
  })
  it('periods stop double charging', () => {
    const d = new Date(Date.UTC(2026, 9, 17))
    expect(periodKey('MONTHLY', { date: d })).toBe('2026-10')
    expect(periodKey('PER_LEVEL', { date: d, levelId: 'L1' })).toBe('L:L1')
    expect(periodKey('YEARLY', { date: d })).toBe('Y:2026')
    expect(periodKey('ONCE', { date: d })).toBe('ONCE')
    expect(periodKey('MANUAL', { date: d })).toBeNull()
  })
  it('consequences only for unpaid charges past their due date', () => {
    const past = '2026-10-01'
    const future = '2099-01-01'
    const c = (onUnpaid: string, status: string, dueDate: string, paid = 0) => ({ onUnpaid, invoice: { status, dueDate, totalAmount: 100, paidAmount: paid } })
    const now = new Date('2026-10-17T00:00:00Z')
    expect([...activeConsequences([c('LOCK_LMS', 'ISSUED', past), c('BLOCK_NEXT', 'ISSUED', future), c('COUNT_WARNING', 'PAID', past, 100)], now)]).toEqual(['LOCK_LMS'])
  })

  // S960–S963 (owner 14/12): the lessons lock
  const now = new Date('2026-12-14T10:00:00Z')
  const lock = (dueDate: string, graceUntil: string | null = null, status = 'ISSUED') => ({ onUnpaid: 'LOCK_LMS', graceUntil, invoice: { status, dueDate, totalAmount: 100, paidAmount: 0 } })
  it('recorded courses can be without the fee in one rule; a group or a student still beats it', () => {
    const rules: FeeRuleLite[] = [
      { scopeType: 'RECORDED', scopeId: 'ALL', mode: 'EXEMPT', amount: null, frequency: null, onUnpaid: null },
      { scopeType: 'LEVEL', scopeId: 'L1', mode: 'REQUIRED', amount: 70, frequency: null, onUnpaid: null },
      { scopeType: 'GROUP', scopeId: 'g9', mode: 'REQUIRED', amount: 40, frequency: null, onUnpaid: null },
    ]
    expect(resolveFee(platform, rules, { RECORDED: 'ALL', LEVEL: 'L1' })).toMatchObject({ mode: 'EXEMPT', from: 'RECORDED' })
    expect(resolveFee(platform, rules, { RECORDED: null, LEVEL: 'L1' })).toMatchObject({ mode: 'REQUIRED', amount: 70 })
    expect(resolveFee(platform, rules, { RECORDED: 'ALL', GROUP: 'g9' })).toMatchObject({ mode: 'REQUIRED', amount: 40 })
  })
  it('locked after the due date, warned within three days, silent before and after paying', () => {
    expect(lockState([lock('2026-12-13T10:00:00Z')], now)).toMatchObject({ state: 'LOCKED' })
    expect(lockState([lock('2026-12-17T20:00:00Z')], now)).toMatchObject({ state: 'SOON' })
    expect(lockState([lock('2026-12-18T10:00:00Z')], now)).toBeNull()
    expect(lockState([lock('2026-12-13T10:00:00Z', null, 'PAID')], now)).toBeNull()
    expect(lockState([{ ...lock('2026-12-13T10:00:00Z'), onUnpaid: 'REMIND' }], now)).toBeNull()
  })
  it('«open for a week» opens the lessons until that day, and leaves the other consequences', () => {
    expect(lockState([lock('2026-12-01T10:00:00Z', '2026-12-21T10:00:00Z')], now)).toBeNull()
    expect(lockState([lock('2026-12-01T10:00:00Z', '2026-12-15T10:00:00Z')], now)).toMatchObject({ state: 'SOON' })
    expect(lockState([lock('2026-12-01T10:00:00Z', '2026-12-14T09:00:00Z')], now)).toMatchObject({ state: 'LOCKED' })
    expect([...activeConsequences([lock('2026-12-01T10:00:00Z', '2026-12-21T10:00:00Z'), { ...lock('2026-12-01T10:00:00Z', '2026-12-21T10:00:00Z'), onUnpaid: 'BLOCK_NEXT' }], now)]).toEqual(['BLOCK_NEXT'])
  })
  it('days are Cairo calendar days', () => {
    expect(daysUntil(Date.parse('2026-12-14T21:59:00Z'), now)).toBe(0)
    expect(daysUntil(Date.parse('2026-12-14T22:30:00Z'), now)).toBe(1) // half past midnight in Cairo
  })
  it('finished courses stay open by the setting; an exempt recorded course is never closed', () => {
    expect(lockSpares({ kind: 'GROUP', finished: true }, { keepFinishedOpen: true, recordedExempt: false })).toBe(true)
    expect(lockSpares({ kind: 'GROUP', finished: true }, { keepFinishedOpen: false, recordedExempt: false })).toBe(false)
    expect(lockSpares({ kind: 'RECORDED', finished: false }, { keepFinishedOpen: true, recordedExempt: true })).toBe(true)
    expect(lockSpares({ kind: 'GROUP', finished: false }, { keepFinishedOpen: true, recordedExempt: true })).toBe(false)
  })

  // S973 (owner 14/12): a platform fee given back = a month that is not paid
  const ch = (id: string, createdAt: string, status: string, o: { key?: string; refundedAt?: string; dueDate?: string } = {}) => ({
    id, feeTypeId: 'f', onUnpaid: 'LOCK_LMS', periodKey: o.key ?? '2026-12', createdAt, refundedAt: o.refundedAt ?? null, graceUntil: null as string | null,
    invoice: { status, dueDate: o.dueDate ?? '2026-12-08T10:00:00Z', totalAmount: 100, paidAmount: status === 'PAID' ? 100 : 0, refundedAmount: o.refundedAt ? 100 : 0 },
  })
  const state = (l: ReturnType<typeof ch>[], at = now) => lockState(lockingCharges(l, at), at)
  it('S973: given back → closed from that moment, even before the due date, until its month ends', () => {
    const back = ch('a', '2026-12-01T10:00:00Z', 'PAID', { refundedAt: '2026-12-12T10:00:00Z', dueDate: '2026-12-20T10:00:00Z' })
    expect(state([back])).toMatchObject({ state: 'LOCKED', lockAt: new Date('2026-12-12T10:00:00Z') })
    expect(state([back], new Date('2026-12-31T21:00:00Z'))).toMatchObject({ state: 'LOCKED' })
    expect(state([back], new Date('2026-12-31T22:30:00Z'))).toBeNull() // January in Cairo
    expect(state([ch('a', '2026-12-01T10:00:00Z', 'PAID')])).toBeNull()
    expect(state([{ ...back, graceUntil: '2026-12-30T10:00:00Z' }])).toBeNull() // opened by staff
  })
  it('S973: charged again → closed until the new one is paid, then open; a small part given back closes nothing', () => {
    const back = ch('a', '2026-12-01T10:00:00Z', 'PAID', { refundedAt: '2026-12-12T10:00:00Z' })
    const again = state([back, ch('b', '2026-12-13T10:00:00Z', 'ISSUED', { dueDate: '2026-12-20T10:00:00Z' })])
    expect(again).toMatchObject({ state: 'LOCKED' })
    expect(again!.due.map((c) => c.id)).toEqual(['b'])
    expect(state([back, ch('b', '2026-12-13T10:00:00Z', 'PAID')])).toBeNull()
    expect(givenBack({ status: 'PAID', paidAmount: 100, refundedAmount: 20 })).toBe(false)
    expect(givenBack({ status: 'PAID', paidAmount: 100, refundedAmount: 80 })).toBe(true)
  })
  it('S973: when a period ends', () => {
    expect(periodEnd('2026-12', now)).toEqual(new Date('2026-12-31T22:00:00Z'))
    expect(periodEnd('2026-12~abc', now)).toEqual(new Date('2026-12-31T22:00:00Z'))
    expect(periodEnd('Y:2026', now)).toEqual(new Date('2026-12-31T22:00:00Z'))
    expect(periodEnd('M:abc', '2026-12-14T10:00:00Z')).toEqual(new Date('2026-12-31T22:00:00Z'))
    expect(periodEnd('L:x', now)).toBeNull()
  })

  // S968 + S970 (owner 14/12)
  const D = (x: string) => new Date(x)
  it('S968: the closed time is the time between the due date and the payment, without the week opened by staff', () => {
    expect(lockedSpans({ dueDate: '2026-12-01T00:00:00Z', paidAt: '2026-12-04T00:00:00Z' }, now)).toEqual([{ from: D('2026-12-01T00:00:00Z'), to: D('2026-12-04T00:00:00Z') }])
    expect(lockedSpans({ dueDate: '2026-12-05T00:00:00Z', paidAt: '2026-12-04T00:00:00Z' }, now)).toEqual([]) // paid in time
    expect(lockedSpans({ dueDate: '2026-12-10T00:00:00Z', paidAt: null }, now)).toEqual([{ from: D('2026-12-10T00:00:00Z'), to: now }])
    // closed on the 1st, opened on the 3rd for 7 days, paid on the 12th → closed 1–3 and 10–12
    expect(lockedSpans({ dueDate: '2026-12-01T00:00:00Z', graceUntil: '2026-12-10T00:00:00Z', paidAt: '2026-12-12T00:00:00Z' }, now)).toEqual([
      { from: D('2026-12-01T00:00:00Z'), to: D('2026-12-03T00:00:00Z') }, { from: D('2026-12-10T00:00:00Z'), to: D('2026-12-12T00:00:00Z') }])
  })
  it('S968: a homework gets back only the closed time it lived through, and two fees at once count once', () => {
    const span = (a: string, b: string) => ({ from: D(a), to: D(b) })
    const due = D('2026-12-05T00:00:00Z'), opened = D('2026-11-28T00:00:00Z')
    expect(dueAfterLock(due, opened, [])).toEqual(due)
    expect(dueAfterLock(due, opened, [span('2026-12-03T00:00:00Z', '2026-12-08T00:00:00Z')])).toEqual(D('2026-12-10T00:00:00Z'))
    expect(dueAfterLock(due, opened, [span('2026-12-06T00:00:00Z', '2026-12-08T00:00:00Z')])).toEqual(due) // it was already late
    expect(dueAfterLock(due, D('2026-12-04T00:00:00Z'), [span('2026-12-01T00:00:00Z', '2026-12-04T12:00:00Z')])).toEqual(D('2026-12-05T12:00:00Z')) // only since it opened
    expect(dueAfterLock(due, opened, [span('2026-12-01T00:00:00Z', '2026-12-03T00:00:00Z'), span('2026-12-02T00:00:00Z', '2026-12-04T00:00:00Z')])).toEqual(D('2026-12-08T00:00:00Z'))
  })
  it('S970: paid before any warning / after the warning / only after the lock / still closed / not due yet', () => {
    const o = (dueDate: string, paidAt: string | null, graceUntil: string | null = null) => lockOutcome({ dueDate, paidAt, graceUntil }, now)
    expect(o('2026-12-10T10:00:00Z', '2026-12-02T10:00:00Z')).toBe('EARLY')
    expect(o('2026-12-10T10:00:00Z', '2026-12-08T10:00:00Z')).toBe('AFTER_WARNING')
    expect(o('2026-12-10T10:00:00Z', '2026-12-12T10:00:00Z')).toBe('AFTER_LOCK')
    expect(o('2026-12-10T10:00:00Z', null)).toBe('LOCKED')
    expect(o('2026-12-20T10:00:00Z', null)).toBe('WAITING')
    expect(o('2026-12-10T10:00:00Z', null, '2026-12-17T10:00:00Z')).toBe('WAITING') // opened by staff
  })
})
