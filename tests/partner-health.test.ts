import { describe, expect, it } from 'vitest'
import {
  areaMap, canClose, cleanAreas, cleanTransport, contractDraft, endingSteps, exclusivityProblem, healthOf, profitOf, transportDue,
  type HealthFacts,
} from '@/lib/partners/health-rules'

const ok: HealthFacts = { activeGroups: 2, attendancePct: 90, lateDays: 0, oldRequests: 0, openIssues: 0, disputes: 0, asleep: false, contractDaysLeft: 200, hasContract: true, newGroupsBlocked: false }

describe('partner health', () => {
  it('a partner with nothing wrong is green, 100', () => {
    expect(healthOf(ok)).toMatchObject({ score: 100, colour: 'GREEN', reasons: [] })
  })
  it('small things make it yellow, with the reasons worst first', () => {
    const h = healthOf({ ...ok, attendancePct: 70, lateDays: 10, asleep: true })
    expect(h.colour).toBe('YELLOW')
    expect(h.score).toBe(65)
    expect(h.reasons.map((r) => r.key)).toEqual(['LATE', 'ATTENDANCE', 'ASLEEP'])
  })
  it('a hard reason is red whatever the score', () => {
    expect(healthOf({ ...ok, lateDays: 31 }).colour).toBe('RED')
    expect(healthOf({ ...ok, contractDaysLeft: -1 }).colour).toBe('RED')
    expect(healthOf({ ...ok, newGroupsBlocked: true }).colour).toBe('RED')
  })
  it('no sessions yet is not counted as bad attendance; an open-ended contract is not «ending»', () => {
    expect(healthOf({ ...ok, attendancePct: null, contractDaysLeft: null }).score).toBe(100)
  })
  it('the score never goes below zero', () => {
    expect(healthOf({ activeGroups: 0, attendancePct: 10, lateDays: 90, oldRequests: 9, openIssues: 9, disputes: 9, asleep: true, contractDaysLeft: -5, hasContract: true, newGroupsBlocked: true }).score).toBe(0)
  })
})

describe('what a partner brings in', () => {
  it('income minus what we pay; margin on the income', () => {
    expect(profitOf({ familyIncome: 9000, fromPartner: 1000, toPartner: 2000, instructorCost: 3000, sessionsWithoutRate: 0, transport: 500 })).toEqual({ income: 10000, cost: 5500, net: 4500, marginPct: 45, rough: false })
  })
  it('no income = no margin; sessions with no known rate mark it rough', () => {
    expect(profitOf({ familyIncome: 0, fromPartner: 0, toPartner: 0, instructorCost: 0, sessionsWithoutRate: 3, transport: 0 })).toMatchObject({ marginPct: null, rough: true })
  })
})

describe('transport allowance', () => {
  const P = 'cmplace0000000001', Q = 'cmplace0000000002'
  it('keeps only real amounts', () => {
    expect(cleanTransport({ [P]: '50', [Q]: -3, x: 20, cmplace0000000003: 99999 })).toEqual({ [P]: 50 })
    expect(cleanTransport(null)).toEqual({})
  })
  it('one trip a day per place, whatever the number of sessions; a place with no allowance is free', () => {
    const due = transportDue([
      { teacherId: 't1', campusId: P, day: '2026-12-01' }, { teacherId: 't1', campusId: P, day: '2026-12-01' },
      { teacherId: 't1', campusId: P, day: '2026-12-02' }, { teacherId: 't1', campusId: Q, day: '2026-12-02' },
      { teacherId: 't2', campusId: P, day: '2026-12-01' },
    ], { [P]: 50 })
    expect(due.get('t1')).toEqual({ trips: 2, amount: 100 })
    expect(due.get('t2')).toEqual({ trips: 1, amount: 50 })
  })
})

describe('areas and exclusivity', () => {
  const list = [
    { id: 'a', name: 'School A', area: 'الكوثر', exclusive: true, kind: 'SCHOOL', active: true },
    { id: 'b', name: 'School B', area: 'الكوثر', exclusive: false, kind: 'SCHOOL', active: true },
    { id: 'c', name: 'Hotel C', area: 'الكوثر', exclusive: false, kind: 'COMPANY', active: true },
    { id: 'd', name: 'Old D', area: 'الدهار', exclusive: false, kind: 'SCHOOL', active: false },
    { id: 'e', name: 'No area E', area: null, exclusive: false, kind: 'SCHOOL', active: true },
  ]
  it('the map: who is where, the clash, the empty areas, the partners with no area', () => {
    const m = areaMap(list, ['الكوثر', 'الدهار'])
    expect(m.rows.find((r) => r.area === 'الكوثر')!.clashes).toEqual([{ exclusive: 'School A', other: 'School B' }])
    expect(m.empty).toEqual(['الدهار'])
    expect(m.noArea).toEqual([{ id: 'e', name: 'No area E' }])
  })
  it('a new school cannot enter an area a school holds exclusively; another kind can', () => {
    expect(exclusivityProblem({ id: 'n', kind: 'SCHOOL', exclusive: false }, 'الكوثر', list)).toMatch(/School A/)
    expect(exclusivityProblem({ id: 'n', kind: 'NURSERY', exclusive: false }, 'الكوثر', list)).toBeNull()
    expect(exclusivityProblem({ id: 'n', kind: 'SCHOOL', exclusive: true }, 'الدهار', list)).toBeNull()
  })
  it('exclusivity cannot be given where a partner of the same kind already works', () => {
    expect(exclusivityProblem({ id: 'b', kind: 'COMPANY', exclusive: true }, 'الكوثر', list)).toMatch(/Hotel C/)
  })
  it('the list of areas is cleaned; an empty one falls back to ours', () => {
    expect(cleanAreas([' الجونة ', 'الجونة', '<b>', 'x'])).toEqual(['الجونة'])
    expect(cleanAreas([]).length).toBeGreaterThan(5)
  })
})

describe('the orderly ending', () => {
  const none = { activeGroups: 0, activeStudents: 0, openStatements: 0, openRequests: 0, pendingCollections: 0, accounts: 2, waitingLeads: 0 }
  it('running groups, open statements and noted payments block the close', () => {
    expect(canClose(endingSteps({ ...none, activeGroups: 1, activeStudents: 8 }))).toBe(false)
    expect(canClose(endingSteps({ ...none, openStatements: 1 }))).toBe(false)
    expect(canClose(endingSteps({ ...none, pendingCollections: 1 }))).toBe(false)
  })
  it('open requests and families to call are shown but do not block', () => {
    const s = endingSteps({ ...none, openRequests: 2, waitingLeads: 3, unbilledSessions: 4 }) // S2511: the last sessions with no statement
    expect(s.filter((x) => !x.done).map((x) => x.key)).toEqual(['UNBILLED', 'REQUESTS', 'LEADS'])
    expect(canClose(s)).toBe(true)
  })
})

describe('the contract draft', () => {
  it('one way of working: its own title, its clauses and the common ones, blanks left as dots', () => {
    const d = contractDraft(['REFERRAL'], { months: '2', incentive: '100' })
    expect(d.title).toBe('اتفاق ترشيح')
    expect(d.sections).toHaveLength(2)
    expect(d.sections[0].clauses.join(' ')).toContain('100 جنيه')
    expect(d.sections[1].clauses[0]).toContain('……………')
  })
  it('several ways: one cooperation contract with a section each', () => {
    const d = contractDraft(['HOSTING', 'SPONSOR'], {})
    expect(d.title).toBe('عقد تعاون مع TechNova')
    expect(d.sections.map((s) => s.heading)).toEqual(['عقد استضافة أنشطة TechNova', 'اتفاق رعاية مقاعد تعليمية', 'أحكام عامة'])
  })
})
