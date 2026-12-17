import { describe, expect, it } from 'vitest'
import { groupFlags, isPayer, payToOf } from '@/lib/partner-portal/rules'

/** Schools part هـ (17/12): families pay the school, or either side (owner 16/12 answer 7). */
describe('who the families of a programme pay', () => {
  it('SCHOOL = invoices for the record, families pay the body', () => {
    expect(groupFlags({ payer: 'SCHOOL', shape: 'GROUPS' })).toEqual({ familyBilled: true, familyMessages: true, payTo: 'SCHOOL' })
  })
  it('EITHER = normal invoices, the body may note a payment', () => {
    expect(groupFlags({ payer: 'EITHER', shape: 'GROUPS' })).toEqual({ familyBilled: true, familyMessages: true, payTo: 'BOTH' })
  })
  it('the old payers keep paying TechNova (or nobody)', () => {
    expect(payToOf('FAMILY')).toBeNull()
    expect(payToOf('BODY')).toBeNull()
    expect(payToOf(null)).toBeNull()
  })
  it('both new values are accepted', () => {
    expect(isPayer('SCHOOL') && isPayer('EITHER')).toBe(true)
    expect(isPayer('PARENTS')).toBe(false)
  })
})
