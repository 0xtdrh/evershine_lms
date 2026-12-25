/** Night 25/12, rule 26 («an attacker's eyes on money»): each case was tried on the test copy and worked before its fix. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { invoicePaid } from '@/lib/bookings/rules'
import { passPaid } from '@/lib/events/pass-rules'
import { moneyStillThere } from '@/lib/recorded/rules'

const src = (f: string) => readFileSync(f, 'utf8')

describe('one pound does not keep a seat (instalments)', () => {
  const inv = (paidAmount: number, refundedAmount = 0) => ({ totalAmount: 950, paidAmount, refundedAmount, status: 'PARTIALLY_PAID' })
  it('asks for the first instalment', () => {
    expect(invoicePaid(inv(1), true, 380)).toBe(false)
    expect(invoicePaid(inv(379.98), true, 380)).toBe(false)
    expect(invoicePaid(inv(380), true, 380)).toBe(true)
  })
  it('money given back does not count', () => expect(invoicePaid(inv(380, 200), true, 380)).toBe(false))
  it('no schedule = any part, no instalments = the whole', () => {
    expect(invoicePaid(inv(1), true, null)).toBe(true)
    expect(invoicePaid(inv(949), false, 380)).toBe(false)
  })
  it('both places that confirm a booking use the first instalment', () => expect(src('lib/bookings/engine.ts').match(/await firstPart\(/g)).toHaveLength(2))
})

describe('a cancelled receipt or a refund closes what it opened', () => {
  it('recorded course', () => {
    expect(moneyStillThere([{ total: 1450, paid: 1450, refunded: 0 }])).toBe(true)
    expect(moneyStillThere([{ total: 1450, paid: 0, refunded: 0 }])).toBe(false)
    expect(moneyStillThere([{ total: 1450, paid: 1450, refunded: 1450 }])).toBe(false)
    expect(moneyStillThere([{ total: 0, paid: 0, refunded: 0 }])).toBe(true)
    expect(moneyStillThere([])).toBe(true)
  })
  it('events pass', () => {
    expect(passPaid({ status: 'PAID', paid: 300, refunded: 0 })).toBe(true)
    expect(passPaid({ status: 'ISSUED', paid: 0, refunded: 0 })).toBe(false)
    expect(passPaid({ status: 'PAID', paid: 300, refunded: 300 })).toBe(false)
    expect(passPaid({ status: 'PAID', paid: 0, refunded: 0 })).toBe(true)
  })
  it('referral reward', () => expect(src('lib/payments/void.ts')).toContain('takeBackReferralIfRefunded(v.studentId, user.id, { receiptCancelled: true })'))
})

describe('cash box', () => {
  it('who counts blind is not told the expected amount in the answer', () => {
    const f = src('lib/treasury/engine.ts')
    expect(f).toContain('expected: sees ? expected : null, difference: sees ? difference : null')
  })
  it('«paid from» changed on an expense or a salary moves the money to the right box', () => {
    const f = src('lib/treasury/sync.ts')
    for (const s of ['e', 's']) expect(f).toContain(`SET m.method = COALESCE(NULLIF(${s}.paymentSource, ''), 'Cash'), m.accountId = NULL`)
  })
})

it('a hold that ended with a small part paid is given to a person, never kept in silence', () => {
  expect(src('lib/bookings/engine.ts')).toContain('tellStaffUnpaidAttending(b.id, state.paidAmount)')
})
