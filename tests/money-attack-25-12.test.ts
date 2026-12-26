/** Night 25/12, rule 26 («an attacker's eyes on money»): each case was tried on the test copy and worked before its fix. */
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { invoicePaid } from '@/lib/bookings/rules'
import { passPaid } from '@/lib/events/pass-rules'
import { moneyStillThere } from '@/lib/recorded/rules'
import { paidFromVerdict, type PaidFromMovement } from '@/lib/treasury/paid-from'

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
  describe('«paid from» changed on an expense or a salary', () => {
    const m = (o: Partial<PaidFromMovement> = {}): PaidFromMovement => ({ date: new Date('2026-12-20T00:00:00Z'), createdAt: new Date('2026-12-20T10:00:00Z'), campusId: 'A', reconciled: false, fromAccountId: 'bank', toAccountId: 'box', ...o })
    const count = (accountId: string, day: string, at = `${day}T18:00:00Z`) => ({ accountId, date: new Date(`${day}T00:00:00Z`), createdAt: new Date(at) })
    const campus = new Map<string, string | null>([['bank', null], ['box', 'A'], ['other', 'B']])
    const v = (x: PaidFromMovement, counts = [] as ReturnType<typeof count>[], locks: string[] = []) => paidFromVerdict(x, counts, new Set(locks), campus)
    it('moves when both boxes were last counted before it', () => {
      expect(v(m())).toBe('MOVE')
      expect(v(m(), [count('bank', '2026-12-19'), count('box', '2026-12-19'), count('other', '2026-12-24')])).toBe('MOVE')
    })
    it('stays when either box was counted that day or later', () => {
      expect(v(m(), [count('bank', '2026-12-21')])).toBe('COUNTED')
      expect(v(m(), [count('box', '2026-12-20')])).toBe('COUNTED')
    })
    it('stays when it was already entered at the count, even with a later date', () => expect(v(m({ date: new Date('2026-12-25T00:00:00Z') }), [count('box', '2026-12-22')])).toBe('COUNTED'))
    it('stays in a closed month of the company or of the branch', () => {
      expect(v(m(), [], ['2026-12|ALL'])).toBe('CLOSED')
      expect(v(m(), [], ['2026-12|A'])).toBe('CLOSED')
      expect(v(m({ campusId: null }), [], ['2026-12|A'])).toBe('CLOSED')
      expect(v(m(), [], ['2026-12|B', '2026-11|ALL'])).toBe('MOVE')
    })
    it('stays when the bank matched it; two methods of one box only change the word', () => {
      expect(v(m({ reconciled: true }))).toBe('BANK')
      expect(v(m({ toAccountId: 'bank' }), [count('bank', '2026-12-24')])).toBe('RELABEL')
    })
    it('a method with no box, or a movement not placed yet, asks about the one box there is', () => {
      expect(v(m({ toAccountId: null }), [count('bank', '2026-12-21')])).toBe('COUNTED')
      expect(v(m({ fromAccountId: null }))).toBe('MOVE')
    })
    it('the sync moves only through that rule and data health lists the rest', () => {
      expect(src('lib/treasury/sync.ts')).toContain('await movePaidFrom()')
      expect(src('lib/treasury/sync.ts')).not.toContain('paymentSource, \'\'), \'Cash\'), m.accountId')
      expect(src('lib/health/checks.ts')).toContain('paidFromToDecide()')
    })
  })
})

it('a hold that ended with a small part paid is given to a person, never kept in silence', () => {
  expect(src('lib/bookings/engine.ts')).toContain('tellStaffUnpaidAttending(b.id, state.paidAmount)')
})
