import { describe, expect, it } from 'vitest'
import { computeDeal, dealProblem, termsCovered, termsProblem, type Deal, type DealFacts } from '@/lib/partners/deal'

/** Schools part د (17/12): «per student per term» + term dates set by TechNova. */
const facts = (x: Partial<DealFacts> = {}): DealFacts => ({ collected: 0, refunds: 0, discounts: 0, sessionsHeld: 40, sessionsCancelledByPartner: 0, students: 120, groups: 4, months: 4, ...x })
const school = (x: Partial<Deal> = {}): Deal => ({
  collector: 'INSTITUTION', components: [{ kind: 'PER_STUDENT_TERM', value: 300 }], countPartnerCancelled: true, period: 'TERM',
  terms: [{ name: 'الترم الأول', from: '2027-02-01', to: '2027-05-31' }, { name: 'الترم التاني', from: '2027-09-15', to: '2028-01-15' }], ...x,
})

describe('per student per term (schools part د)', () => {
  it('the school pays 300 for each of the 120 real children of the term → 36,000', () => {
    const r = computeDeal(school(), facts({ terms: 1 }))
    expect(r.lines[0]).toMatchObject({ labelAr: 'على كل طالب في الترم', quantity: 120, rate: 300, amount: 36000 })
    expect(r.balanceForTechNova).toBe(36000)
  })
  it('no terms counted = one term (a statement made by hand for a term)', () => {
    expect(computeDeal(school(), facts()).balanceForTechNova).toBe(36000)
  })
  it('a statement covering two terms counts the children twice', () => {
    expect(computeDeal(school(), facts({ terms: 2 })).lines[0].quantity).toBe(240)
  })
  it('the term dates the period covers: the whole term, most of it, or a month inside it', () => {
    const t = school().terms
    expect(termsCovered(t, '2027-02-01', '2027-05-31')).toBe(1)
    expect(termsCovered(t, '2027-02-01', '2028-01-31')).toBe(2)
    expect(termsCovered(t, '2027-02-10', '2027-05-31')).toBe(1)
    expect(termsCovered(t, '2027-03-01', '2027-03-31')).toBe(0)
    expect(termsCovered([], '2027-02-01', '2027-05-31')).toBe(0)
  })
  it('rules: the piece needs a term deal; each term needs a name and dates in order; no overlap; at most 6', () => {
    expect(termsProblem(school({ period: 'MONTH' }))).toMatch(/per student per term/)
    expect(termsProblem(school({ terms: [{ name: ' ', from: '2027-02-01', to: '2027-05-31' }] }))).toMatch(/name/)
    expect(termsProblem(school({ terms: [{ name: 'X', from: '2027-05-31', to: '2027-02-01' }] }))).toMatch(/dates/)
    expect(termsProblem(school({ terms: [{ name: 'A', from: '2027-02-01', to: '2027-05-31' }, { name: 'B', from: '2027-05-01', to: '2027-08-31' }] }))).toMatch(/overlap/)
    expect(termsProblem(school({ terms: Array.from({ length: 7 }, (_, i) => ({ name: `T${i}`, from: `202${i}-01-01`, to: `202${i}-02-01` })) }))).toMatch(/6/)
    expect(dealProblem(school())).toBeNull()
  })
})
