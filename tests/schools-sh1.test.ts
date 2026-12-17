import { describe, expect, it } from 'vitest'
import { familyMessagesByShape, groupFlags, isPayer } from '@/lib/partner-portal/rules'
import { bodyPaidRule } from '@/lib/teachers/employment'

// ش1 (owner 16/12): the minimum for a first school / nursery — who pays, quiet groups, the trainer's pay
describe('who pays → the group flags', () => {
  it('a normal group / families pay: billed and messaged', () => {
    expect(groupFlags(null)).toEqual({ familyBilled: true, familyMessages: true, payTo: null })
    expect(groupFlags({ payer: 'FAMILY', shape: 'GROUPS' })).toEqual({ familyBilled: true, familyMessages: true, payTo: null })
  })
  it('the body pays inside the school day: no family invoices, no automatic family messages', () => {
    expect(groupFlags({ payer: 'BODY', shape: 'IN_DAY' })).toEqual({ familyBilled: false, familyMessages: false, payTo: null })
  })
  it('free after-school groups still get the messages unless switched off', () => {
    expect(groupFlags({ payer: 'FREE', shape: 'GROUPS' })).toEqual({ familyBilled: false, familyMessages: true, payTo: null })
    expect(groupFlags({ payer: 'FREE', shape: 'GROUPS', familyMessages: false }).familyMessages).toBe(false)
    expect(groupFlags({ payer: 'BODY', shape: 'IN_DAY', familyMessages: true }).familyMessages).toBe(true)
  })
  it('quiet shapes and payers', () => {
    expect(familyMessagesByShape('IN_DAY')).toBe(false)
    expect(familyMessagesByShape('CAMP')).toBe(false)
    expect(familyMessagesByShape('GROUPS')).toBe(true)
    expect(isPayer('BODY')).toBe(true)
    expect(isPayer('PARENT')).toBe(false)
  })
})

describe('the trainer in a body-paid group', () => {
  const pct = { percent: 40, perSession: null as number | null }
  it('a percentage of no family money becomes his per-session rate (first one set)', () => {
    expect(bodyPaidRule(pct, false, [null, 120, 100])).toEqual({ percent: null, perSession: 120 })
  })
  it('families pay → unchanged', () => {
    expect(bodyPaidRule(pct, true, [null, 120])).toBe(pct)
  })
  it('no rate anywhere → unchanged (staff add it by hand)', () => {
    expect(bodyPaidRule(pct, false, [null, null, 0])).toBe(pct)
  })
  it('a per-session rule stays as it is', () => {
    const r = { percent: 40, perSession: 90 }
    expect(bodyPaidRule(r, false, [150])).toBe(r)
  })
})
