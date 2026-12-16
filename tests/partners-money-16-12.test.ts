import { describe, expect, it } from 'vitest'
import { computeDeal, dealAdjustment, type Deal, type DealFacts } from '@/lib/partners/deal'

// 16/12 (owner): the four partner-money fixes before launch — the pure part (statements double billing + P&L/profit live in e2e)
const facts = (x: Partial<DealFacts> = {}): DealFacts => ({ collected: 10000, refunds: 0, discounts: 0, sessionsHeld: 8, sessionsCancelledByPartner: 0, students: 15, groups: 2, months: 1, ...x })
const partnerCollects: Deal = { collector: 'PARTNER', components: [{ kind: 'PERCENT', value: 60 }], countPartnerCancelled: false, period: 'MONTH' }
const weCollect: Deal = { ...partnerCollects, collector: 'TECHNOVA', components: [{ kind: 'PERCENT', value: 30 }] }

describe('the partner collects, but part of the money reached TechNova', () => {
  it('the partner owes our 60% of everything minus what we already hold', () => {
    const r = computeDeal(partnerCollects, facts({ technovaHeld: 4000 }))
    // 60% of 10 000 = 6 000; we already hold 4 000 → the partner owes 2 000
    expect(r.balanceForTechNova).toBe(2000)
    expect(r.lines.some((l) => l.payer === 'TECHNOVA' && l.amount === 4000)).toBe(true)
  })
  it('we hold more than our share → we pay the partner its part', () => {
    expect(computeDeal(partnerCollects, facts({ technovaHeld: 10000 })).balanceForTechNova).toBe(-4000)
  })
  it('nothing held by us = the old result', () => {
    expect(computeDeal(partnerCollects, facts()).balanceForTechNova).toBe(6000)
    expect(computeDeal(partnerCollects, facts({ technovaHeld: 0 })).lines).toHaveLength(1)
  })
  it('TechNova collecting is never touched by it', () => {
    expect(computeDeal(weCollect, facts({ technovaHeld: 10000 })).balanceForTechNova).toBe(-3000)
  })
})

describe('what a statement changes in TechNova money (P&L + profit, never counted twice)', () => {
  it('we collect: the partner share is a cost', () => {
    expect(dealAdjustment('TECHNOVA', -3000, facts())).toBe(-3000)
  })
  it('the partner collects everything: the families money is income already, so the partner keeps 40% = a cost', () => {
    const bal = computeDeal(partnerCollects, facts()).balanceForTechNova // 6 000 from the partner
    expect(dealAdjustment('PARTNER', bal, facts())).toBe(-4000)
  })
  it('the partner collects, some reached us: still the partner share only', () => {
    const f = facts({ technovaHeld: 4000 })
    expect(dealAdjustment('PARTNER', computeDeal(partnerCollects, f).balanceForTechNova, f)).toBe(-4000)
  })
  it('an institution pays us: income', () => {
    expect(dealAdjustment('INSTITUTION', 5000, facts({ collected: 0 }))).toBe(5000)
  })
})
