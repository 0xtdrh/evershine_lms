import { describe, expect, it } from 'vitest'
import { candidateSchema, canMove, needsNote, stageOf } from '@/lib/hiring/rules'
import { average, planVisitSchema, visitDue } from '@/lib/quality/rules'
import { goalFor, goalsSchema, goalState, pacedGoal } from '@/lib/staff/goals-rules'

describe('S2686 candidates', () => {
  it('reads the step of an old application from its status', () => {
    expect(stageOf({ status: 'PENDING' })).toBe('NEW')
    expect(stageOf({ status: 'INTERVIEW_SCHEDULED' })).toBe('CALL')
    expect(stageOf({ status: 'APPROVED', stage: 'TRIAL' })).toBe('HIRED')
    expect(stageOf({ status: 'DECLINED', stage: 'TRAINING' })).toBe('REFUSED')
  })
  it('steps may be skipped; hired is never set by a move; refused only opens again', () => {
    expect(canMove('NEW', 'TRIAL')).toBe(true)
    expect(canMove('TRAINING', 'HIRED')).toBe(false)
    expect(canMove('HIRED', 'NEW')).toBe(false)
    expect(canMove('REFUSED', 'TRIAL')).toBe(false)
    expect(canMove('REFUSED', 'NEW')).toBe(true)
    expect(needsNote('REFUSED') && !needsNote('CALL')).toBe(true)
  })
  it('takes Egyptian mobiles only', () => {
    const v = { fullName: 'Omar Ali', wantedRole: 'TEACHER' }
    expect(candidateSchema.safeParse({ ...v, phone: '01033330001' }).success).toBe(true)
    expect(candidateSchema.safeParse({ ...v, phone: '12345' }).success).toBe(false)
  })
})
describe('S2686 session visits', () => {
  it('averages what was marked', () => {
    expect(average({ TIME: 5, CLEAR: 4, HANDS: 4, GROUP: 4, SAFETY: 3, WARMTH: 4 })).toBe(4)
    expect(average(null)).toBeNull()
  })
  it('is due after the months chosen; 0 = never', () => {
    expect(visitDue('2026-09-25', '2026-12-25', 3)).toBe(true)
    expect(visitDue('2026-09-26', '2026-12-25', 3)).toBe(false)
    expect(visitDue(null, '2026-12-25', 3)).toBe(true)
    expect(visitDue(null, '2026-12-25', 0)).toBe(false)
  })
  it('refuses a day that does not exist', () => { expect(planVisitSchema.safeParse({ teacherId: 't', day: '2026-02-30' }).success).toBe(false) })
})
describe('S2684 goals', () => {
  const g = { TEACHER: { attendance: 80 }, 'T:title1': { attendance: 85 }, 'U:user1': { attendance: 70 } }
  it('person, then title, then role', () => {
    expect(goalFor(g, { userId: 'user1', role: 'TEACHER', titleId: 'title1' }, 'attendance')).toBe(70)
    expect(goalFor(g, { userId: 'user2', role: 'TEACHER', titleId: 'title1' }, 'attendance')).toBe(85)
    expect(goalFor(g, { userId: 'user2', role: 'TEACHER' }, 'attendance')).toBe(80)
    expect(goalFor(g, { userId: 'user2', role: 'SECRETARY' }, 'attendance')).toBeNull()
  })
  it('high and low numbers; no number is not a zero', () => {
    expect(goalState(80, 80, 'HIGH')).toBe('MET')
    expect(goalState(73, 80, 'HIGH')).toBe('NEAR')
    expect(goalState(50, 80, 'HIGH')).toBe('FAR')
    expect(goalState(3, 4, 'LOW')).toBe('MET')
    expect(goalState(6, 4, 'LOW')).toBe('FAR')
    expect(goalState(null, 4, 'LOW')).toBe('NO_NUMBER')
  })
  it('half the month asks for half the bookings, never half the percentage', () => {
    expect(pacedGoal('bookings', 20, 0.5)).toBe(10)
    expect(pacedGoal('attendance', 80, 0.5)).toBe(80)
  })
  it('refuses strange keys', () => { expect(goalsSchema.safeParse({ '../x': { a: 1 } }).success).toBe(false) })
})
