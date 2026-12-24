import { describe, expect, it } from 'vitest'
import { cancelCounts, cancelRuleOf, cleanCancelRule, computeDeal, type Deal, type DealFacts } from '@/lib/partners/deal'

const facts = (p: Partial<DealFacts> = {}): DealFacts => ({ collected: 0, refunds: 0, discounts: 0, sessionsHeld: 8, sessionsCancelledByPartner: 3, partnerLateCancels: 1, sessionsCancelledByUs: 2, makeupsHeld: 1, students: 10, groups: 1, months: 1, ...p })
const perSession = (cancellation?: Deal['cancellation'], countPartnerCancelled = true): Deal => ({ collector: 'INSTITUTION', components: [{ kind: 'PER_SESSION', value: 100 }], countPartnerCancelled, cancellation, period: 'MONTH' })
const fixed = (cancellation?: Deal['cancellation']): Deal => ({ collector: 'INSTITUTION', components: [{ kind: 'FIXED_MONTHLY', value: 5000 }], countPartnerCancelled: true, cancellation, period: 'MONTH' })

describe('S2415 cancellation rule of a deal (owner 24/12)', () => {
  it('old deals keep the old switch', () => {
    expect(cancelRuleOf({ countPartnerCancelled: true }).partner).toBe('COUNT')
    expect(cancelRuleOf({ countPartnerCancelled: false }).partner).toBe('FREE')
    expect(cancelRuleOf({ countPartnerCancelled: true }).ours).toBe('NONE')
    expect(computeDeal(perSession(), facts()).sessionsCounted).toBe(11)
    expect(computeDeal(perSession(undefined, false), facts()).sessionsCounted).toBe(8)
  })
  it('partner: COUNT / FREE / LATE only, with some forgiven per month', () => {
    expect(computeDeal(perSession({ partner: 'COUNT', ours: 'NONE' }), facts()).balanceForTechNova).toBe(1100)
    expect(computeDeal(perSession({ partner: 'FREE', ours: 'NONE' }), facts()).balanceForTechNova).toBe(800)
    expect(computeDeal(perSession({ partner: 'LATE', lateHours: 24, ours: 'NONE' }), facts()).sessionsCounted).toBe(9)
    expect(computeDeal(perSession({ partner: 'COUNT', freePerMonth: 2, ours: 'NONE' }), facts()).sessionsCounted).toBe(9)
    expect(computeDeal(perSession({ partner: 'COUNT', freePerMonth: 2, ours: 'NONE' }), facts({ months: 2 })).sessionsCounted).toBe(8)
  })
  it('ours: NONE / MAKEUP shows the make-ups still owed (no money) / DEDUCT in the partner’s favour', () => {
    const none = computeDeal(fixed({ partner: 'COUNT', ours: 'NONE' }), facts())
    expect(none.balanceForTechNova).toBe(5000)
    const mk = computeDeal(fixed({ partner: 'COUNT', ours: 'MAKEUP' }), facts())
    expect(mk.balanceForTechNova).toBe(5000)
    expect(mk.lines.find((l) => l.labelAr.includes('تعويض'))).toMatchObject({ quantity: 1, amount: 0 })
    expect(computeDeal(fixed({ partner: 'COUNT', ours: 'MAKEUP' }), facts({ makeupsHeld: 2 })).lines.some((l) => l.labelAr.includes('تعويض'))).toBe(false)
    const dd = computeDeal(fixed({ partner: 'COUNT', ours: 'DEDUCT', deductPerSession: 250 }), facts())
    expect(dd.balanceForTechNova).toBe(4500)
    // TechNova collects and pays the partner a share: a deduction means TechNova pays MORE
    expect(computeDeal({ ...fixed({ partner: 'COUNT', ours: 'DEDUCT', deductPerSession: 250 }), collector: 'TECHNOVA' }, facts()).balanceForTechNova).toBe(-5500)
  })
  it('cleaning drops bad values and keeps only the fields that matter', () => {
    expect(cleanCancelRule({ partner: 'X', ours: 'NONE' })).toBeNull()
    expect(cleanCancelRule(null)).toBeNull()
    expect(cleanCancelRule({ partner: 'FREE', ours: 'NONE', lateHours: 5, freePerMonth: 3, deductPerSession: 9 })).toEqual({ partner: 'FREE', ours: 'NONE' })
    expect(cleanCancelRule({ partner: 'LATE', lateHours: -4, ours: 'DEDUCT', deductPerSession: '120' })).toEqual({ partner: 'LATE', lateHours: 24, ours: 'DEDUCT', deductPerSession: 120 })
    expect(cancelCounts(cancelRuleOf({ countPartnerCancelled: true, cancellation: { partner: 'COUNT', ours: 'MAKEUP' } }), { sessionsCancelledByPartner: 1, sessionsCancelledByUs: 3, makeupsHeld: 5, months: 1 })).toEqual({ partnerCounted: 1, ours: 3, owed: 0 })
  })
})
