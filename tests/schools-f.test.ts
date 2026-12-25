import { describe, expect, it } from 'vitest'
import { allowedAbsence, bodyPeriods, bodyTeacherProblem, groupsLeftOutside, qualifiedFor } from '@/lib/partners/body-teacher'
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

describe('S1117 cover sessions', () => {
  it('counts each group + day once, only body groups, only our instructors', async () => {
    const { coverCount } = await import('@/lib/partners/body-teacher')
    const rows = [
      { groupId: 'g1', day: '2026-12-01', by: 'ours' },
      { groupId: 'g1', day: '2026-12-01', by: 'ours' }, // a second child, same session
      { groupId: 'g1', day: '2026-12-08', by: 'body' }, // the body's teacher herself
      { groupId: 'g2', day: '2026-12-01', by: 'ours' }, // our own group
      { groupId: 'g1', day: '2026-12-15', by: null },
    ]
    expect(coverCount(rows, new Set(['g1']), new Set(['ours']))).toBe(1)
  })
  it('the deal piece charges the body per covered session', async () => {
    const { computeDeal } = await import('@/lib/partners/deal')
    const r = computeDeal({ collector: 'INSTITUTION', components: [{ kind: 'PER_COVER_SESSION', value: 200 }] } as never, { collected: 0, refunds: 0, discounts: 0, sessionsHeld: 4, sessionsCancelledByPartner: 0, students: 10, groups: 1, months: 1, coverSessions: 2 } as never)
    expect(r.lines[0]).toMatchObject({ quantity: 2, rate: 200, amount: 400 })
    // ZG05: even when TechNova collects the fees, the cover sessions are owed BY the body
    const t = computeDeal({ collector: 'TECHNOVA', components: [{ kind: 'PER_COVER_SESSION', value: 150 }] } as never, { collected: 0, refunds: 0, discounts: 0, sessionsHeld: 4, sessionsCancelledByPartner: 0, students: 10, groups: 1, months: 1, coverSessions: 1 } as never)
    expect(t.lines[0]).toMatchObject({ amount: 150, payer: 'PARTNER' })
    expect(t.balanceForTechNova).toBe(150)
  })
})

describe('S1123 term statements', () => {
  it('a term that ended within 10 days is closed; a running or old one is not', async () => {
    const { termsToClose } = await import('@/lib/partner-portal/money-rules')
    const terms = [{ name: 'T1', from: '2026-09-01', to: '2026-12-10' }, { name: 'T2', from: '2026-12-11', to: '2027-03-01' }, { name: 'T0', from: '2026-02-01', to: '2026-06-01' }]
    expect(termsToClose(terms, '2026-12-18').map((x) => x.name)).toEqual(['T1'])
    expect(termsToClose(terms, '2026-12-25').map((x) => x.name)).toEqual([])
  })
})

describe('S1127 partner money messages are templates', () => {
  it('every partner template uses only known words and sits in the built-in list', async () => {
    const { PARTNER_TEMPLATES } = await import('@/lib/partner-portal/message-texts')
    const { checkTemplate } = await import('@/lib/messages/render')
    const { BUILT_IN } = await import('@/lib/messages/engine')
    for (const x of PARTNER_TEMPLATES) {
      expect(checkTemplate(x as never)).toEqual([])
      expect(BUILT_IN.some((b) => b.key === x.key)).toBe(true)
    }
  })
})

describe('S1129 certificate «in cooperation with»', () => {
  it('a partner place prints the line in the chosen language; our own branch prints nothing', async () => {
    const { fieldText } = await import('@/lib/certificates/design')
    const d = { number: 'TN-CERT-2026-00001', title: 'x', nameAr: null, nameEn: 'A', course: null, level: null, track: null, campus: null, issuedOn: '2026-12-18', finalScore: null }
    expect(fieldText('partnerLine', { ...d, partner: 'مدرسة النور' }, 'AR')).toBe('بالتعاون مع مدرسة النور')
    expect(fieldText('partnerLine', { ...d, partner: 'Nour School' }, 'EN')).toBe('In cooperation with Nour School')
    expect(fieldText('partnerLine', { ...d, partner: null }, 'AR')).toBe('')
  })
})

describe('S1130 partner help answers', () => {
  it('a partner sees only partner answers; families never see them; staff see all', async () => {
    const { audienceFits, kindsFor } = await import('@/lib/support/rules')
    expect(audienceFits('PARTNER', 'PARTNER')).toBe(true)
    expect(audienceFits('ALL', 'PARTNER')).toBe(false)
    expect(audienceFits('PARTNER', 'PARENT')).toBe(false)
    expect(audienceFits('PARTNER', 'STUDENT')).toBe(false)
    expect(audienceFits('PARTNER', 'SECRETARY')).toBe(true)
    expect(audienceFits('ALL', 'PARENT')).toBe(true)
    expect(kindsFor('PARTNER', { studentsCanSend: true, types: {} } as never)).toEqual([])
  })
  it('the six partner answers are in the defaults', async () => {
    const { DEFAULT_ARTICLES } = await import('@/lib/support/faq-defaults')
    expect(DEFAULT_ARTICLES.filter((a) => a.audience === 'PARTNER').length).toBe(6)
  })
})

describe('S1131 programme plan per school year', () => {
  it('cleans the rows: a grade once, a level for each, ALL kept as the key', async () => {
    const { cleanPlan } = await import('@/lib/partners/programme-plan')
    expect(cleanPlan([{ grade: ' KG1 ', levelId: 'L1' }, { grade: 'all', levelId: 'L2' }, { grade: '', levelId: '' }])).toEqual({ rows: [{ grade: 'KG1', levelId: 'L1' }, { grade: 'ALL', levelId: 'L2' }] })
    expect('problem' in cleanPlan([{ grade: 'KG1', levelId: 'L1' }, { grade: 'kg1', levelId: 'L2' }])).toBe(true)
    expect('problem' in cleanPlan([{ grade: 'KG1', levelId: '' }])).toBe(true)
    expect(cleanPlan(null)).toEqual({ rows: [] })
  })
  it('a class takes its own row, else ALL; the levels outside the plan are refused; a started class is skipped', async () => {
    const { levelFor, levelAllowed, applyStep } = await import('@/lib/partners/programme-plan')
    const plan = [{ grade: 'Grade 3', levelId: 'L3' }, { grade: 'ALL', levelId: 'L1' }]
    expect(levelFor(plan, 'grade 3')).toBe('L3')
    expect(levelFor(plan, 'Grade 4')).toBe('L1')
    expect(levelFor([{ grade: 'Grade 3', levelId: 'L3' }], null)).toBe(null)
    expect(levelAllowed(plan, 'L9')).toBe(false)
    expect(levelAllowed([], 'L9')).toBe(true)
    expect(applyStep(plan, { grade: 'Grade 3', levelId: 'L1', started: false })).toEqual({ step: 'SET', levelId: 'L3' })
    expect(applyStep(plan, { grade: 'Grade 3', levelId: 'L1', started: true }).step).toBe('STARTED')
    expect(applyStep(plan, { grade: 'Grade 3', levelId: 'L3', started: true }).step).toBe('SAME')
    expect(applyStep([{ grade: 'Grade 3', levelId: 'L3' }], { grade: 'KG', levelId: null, started: false }).step).toBe('NO_ROW')
  })
})

describe('S1131 the class list guesses the school year', () => {
  it('the longest year written inside the class name wins; nothing → null', async () => {
    const { guessGrade } = await import('@/lib/partners/programme-plan')
    const plan = [{ grade: 'KG1', levelId: 'a' }, { grade: 'KG2', levelId: 'b' }, { grade: 'Grade 1', levelId: 'c' }, { grade: 'Grade 10', levelId: 'd' }, { grade: 'ALL', levelId: 'e' }]
    expect(guessGrade(plan, 'KG1-A')).toBe('KG1')
    expect(guessGrade(plan, 'grade 10 B')).toBe('Grade 10')
    expect(guessGrade(plan, 'Grade 1/C')).toBe('Grade 1')
    expect(guessGrade(plan, 'Nursery')).toBe(null)
  })
})

describe('S2580 giving an instructor to a partner while still teaching our groups', () => {
  const groups = [{ name: 'Robotics A', partnerId: null }, { name: 'School 1', partnerId: 'p1' }, { name: 'Robotics A', partnerId: null }]
  it('names the groups outside that body once', () => { expect(groupsLeftOutside(groups, 'p1')).toEqual(['Robotics A']) })
  it('nothing to ask when the instructor becomes ours again', () => { expect(groupsLeftOutside(groups, null)).toEqual([]) })
})
