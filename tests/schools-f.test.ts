import { describe, expect, it } from 'vitest'
import { allowedAbsence, bodyPeriods, bodyTeacherProblem, qualifiedFor } from '@/lib/partners/body-teacher'
import { paidByTechNovaBetween, paidByTechNovaOn } from '@/lib/teachers/employment'
import { computeDeal, type Deal, type DealFacts } from '@/lib/partners/deal'

const level = { id: 'L1', subjectId: 'C1', trackId: 'T1' }

describe('schools part و — the body’s own instructor', () => {
  it('a qualification covers the level, its course or its track', () => {
    expect(qualifiedFor([{ trackId: null, subjectId: null, levelId: 'L1' }], level)).toBe(true)
    expect(qualifiedFor([{ trackId: null, subjectId: 'C1', levelId: null }], level)).toBe(true)
    expect(qualifiedFor([{ trackId: 'T1', subjectId: null, levelId: null }], level)).toBe(true)
    expect(qualifiedFor([{ trackId: null, subjectId: null, levelId: 'L2' }], level)).toBe(false)
    expect(qualifiedFor([], level)).toBe(false)
  })

  it('refuses another body’s group, a group with no level, and a level with no certificate — never a TechNova instructor', () => {
    const quals = [{ trackId: null, subjectId: null, levelId: 'L1' }]
    expect(bodyTeacherProblem({ partnerId: null, quals: [] }, { partnerId: 'P1', level })).toBeNull()
    expect(bodyTeacherProblem({ partnerId: 'P1', quals }, { partnerId: 'P2', level })).toMatch(/مدرّسة الجهة بتدرّس في جروبات جهتها بس/)
    expect(bodyTeacherProblem({ partnerId: 'P1', quals }, { partnerId: null, level })).toMatch(/جهتها بس/)
    expect(bodyTeacherProblem({ partnerId: 'P1', quals }, { partnerId: 'P1', level: null })).toMatch(/مستوى الجروب/)
    expect(bodyTeacherProblem({ partnerId: 'P1', quals: [] }, { partnerId: 'P1', level })).toMatch(/شهادة تأهيل/)
    expect(bodyTeacherProblem({ partnerId: 'P1', quals }, { partnerId: 'P1', level })).toBeNull()
  })

  it('TechNova never pays the body’s instructor, whatever her own periods say', () => {
    const ours = [{ employer: 'TECHNOVA', kind: 'TEACHER', fromDate: new Date('2026-01-01'), toDate: null }]
    expect(paidByTechNovaOn(bodyPeriods(ours, null), new Date('2026-12-01'))).toBe(true)
    expect(paidByTechNovaOn(bodyPeriods(ours, 'P1'), new Date('2026-12-01'))).toBe(false)
    expect(paidByTechNovaOn(bodyPeriods([], 'P1'), new Date('2026-12-01'))).toBe(false)
    expect(paidByTechNovaBetween(bodyPeriods([], 'P1'), new Date('2026-12-01'), new Date('2026-12-31'))).toBe(false)
  })

  it('the deal decides what may happen when she is away (none = all)', () => {
    expect(allowedAbsence(null)).toEqual(['BODY_SUB', 'OUR_SUB', 'MAKEUP', 'ONLINE', 'CANCEL'])
    expect(allowedAbsence(['MAKEUP', 'CANCEL', 'nonsense'])).toEqual(['MAKEUP', 'CANCEL'])
    expect(allowedAbsence([])).toHaveLength(5)
  })

  it('licence «per own instructor per month» = instructors × months × value', () => {
    const deal: Deal = { collector: 'INSTITUTION', components: [{ kind: 'PER_TEACHER_MONTH', value: 500 }], extras: [], countPartnerCancelled: true, period: 'MONTH' }
    const facts: DealFacts = { collected: 0, refunds: 0, discounts: 0, sessionsHeld: 4, sessionsCancelledByPartner: 0, students: 20, groups: 2, months: 2, teachers: 3 }
    const r = computeDeal(deal, facts)
    expect(r.lines[0]).toMatchObject({ quantity: 6, rate: 500, amount: 3000 })
    expect(r.balanceForTechNova).toBe(3000)
    expect(computeDeal(deal, { ...facts, teachers: undefined }).balanceForTechNova).toBe(0)
  })
})
