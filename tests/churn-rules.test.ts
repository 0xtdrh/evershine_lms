import { describe, expect, it } from 'vitest'
import { churnRisk, handlerNow, needsTask, type ChurnFacts } from '@/lib/churn/rules'

const ok: ChurnFacts = { attendancePct: 95, overdueDays: 0, openComplaints: 0, lowRatings: 0, renewalNo: false, daysSinceAttended: 3, prevAttendancePct: 95, absentStreak: 0, platformStage: 0, sessionsLeft: 6, renewalUnanswered: false }

describe('who may leave (step 4, owner 4/12)', () => {
  it('a happy family is low risk', () => {
    expect(churnRisk(ok)).toMatchObject({ risk: 0, level: 'LOW', reasons: [] })
  })
  it('early signs add up: attendance falling, absences in a row, cycle ending with no renewal answer', () => {
    const c = churnRisk({ ...ok, attendancePct: 60, prevAttendancePct: 90, absentStreak: 3, renewalUnanswered: true, sessionsLeft: 1 })
    expect(c.level).toBe('HIGH')
    expect(c.reasons.map((r) => r.key)).toEqual(expect.arrayContaining(['falling', 'streak', 'renewal']))
    expect(c.reasons.find((r) => r.key === 'falling')!.ar).toBe('الحضور نزل من 90% لـ 60%')
  })
  it('said NO to the renewal = high at once; never above 100', () => {
    expect(churnRisk({ ...ok, renewalNo: true, overdueDays: 30, openComplaints: 1, attendancePct: 30, absentStreak: 4, platformStage: 4 }).risk).toBe(100)
    expect(churnRisk({ ...ok, renewalNo: true, attendancePct: 70 }).level).toBe('HIGH')
  })
  it('secretary first, branch manager after 48 hours; one task at a time, not again within 14 days', () => {
    const t0 = new Date('2026-12-01T08:00:00Z')
    expect(handlerNow(t0, new Date('2026-12-02T08:00:00Z'), false)).toBe('SECRETARY')
    expect(handlerNow(t0, new Date('2026-12-03T08:00:00Z'), false)).toBe('BRANCH_MANAGER')
    expect(handlerNow(t0, new Date('2026-12-09T08:00:00Z'), true)).toBe('NONE')
    const high = churnRisk({ ...ok, renewalNo: true, attendancePct: 40 })
    expect(needsTask(high, null, false, t0)).toBe(true)
    expect(needsTask(high, null, true, t0)).toBe(false)
    expect(needsTask(high, new Date('2026-11-25T08:00:00Z'), false, t0)).toBe(false)
    expect(needsTask(churnRisk(ok), null, false, t0)).toBe(false)
  })
})
