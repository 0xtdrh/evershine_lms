import { describe, expect, it } from 'vitest'
import { daysUntil, fileAlerts, firstWeekTasks, onboardingSteps, reviewDue, staffFileSchema, unused } from '@/lib/staff/hr-rules'

describe('staff file, onboarding, access review — rules (owner 4/12: S306 / S310 / S308)', () => {
  it('S310 alerts: contract in 30 days, ended within 7, probation in 7 — each once', () => {
    expect(daysUntil('2026-12-10', '2026-12-04')).toBe(6)
    const a = fileAlerts({ contractEnd: '2026-12-20', probationEnd: '2026-12-08' }, '2026-12-04')
    expect(a.map((x) => x.kind)).toEqual(['CONTRACT_ENDING', 'PROBATION_ENDING'])
    expect(fileAlerts({ contractEnd: '2026-12-20', alerted: ['C:2026-12-20'] }, '2026-12-04')).toEqual([])
    expect(fileAlerts({ contractEnd: '2027-03-01', probationEnd: '2026-12-30' }, '2026-12-04')).toEqual([])
    expect(fileAlerts({ contractEnd: '2026-12-01' }, '2026-12-04')[0]).toMatchObject({ kind: 'CONTRACT_ENDED', days: -3 })
    expect(fileAlerts({ contractEnd: '2026-11-01' }, '2026-12-04')).toEqual([])
    // a renewed contract (new end date) warns again
    expect(fileAlerts({ contractEnd: '2026-12-25', alerted: ['C:2026-12-20'] }, '2026-12-04')).toHaveLength(1)
  })
  it('S310 the file is checked', () => {
    expect(staffFileSchema.safeParse({ hireDate: '2026-12-01', contractType: 'FIXED', contractStart: '2026-12-01', contractEnd: '2027-11-30' }).success).toBe(true)
    expect(staffFileSchema.safeParse({ contractStart: '2026-12-01', contractEnd: '2026-11-30' }).success).toBe(false)
    expect(staffFileSchema.safeParse({ hireDate: '1/12/2026' }).success).toBe(false)
    expect(staffFileSchema.safeParse({ contractType: 'FOREVER' }).success).toBe(false)
  })
  it('S306 onboarding steps tick themselves', () => {
    const base = { hasTitle: false, hasPlace: true, twoStep: false, guideRead: false, changedPassword: false, signedIn: false, hasManager: false, firstWeekTasks: 0, firstWeekDone: 0 }
    const s = onboardingSteps(base)
    expect(s.total).toBe(8)
    expect(s.done).toBe(2) // account + branch
    expect(onboardingSteps({ ...base, signedIn: true }).steps.find((x) => x.key === 'signIn')!.done).toBe(false) // must change the temporary password too
    const all = onboardingSteps({ hasTitle: true, hasPlace: true, twoStep: true, guideRead: true, changedPassword: true, signedIn: true, hasManager: true, firstWeekTasks: 5, firstWeekDone: 5 })
    expect(all.complete).toBe(true)
    expect(onboardingSteps({ ...base, firstWeekTasks: 0, firstWeekDone: 0 }).steps.find((x) => x.key === 'tasks')!.done).toBe(false)
  })
  it('S306 first-week tasks: common + by job', () => {
    expect(firstWeekTasks('TEACHER').length).toBe(7)
    expect(firstWeekTasks('SECRETARY').some((t) => t.href === '/dashboard/reception')).toBe(true)
    expect(firstWeekTasks('UNKNOWN').length).toBe(4)
    expect(firstWeekTasks('ACCOUNTANT').every((t) => t.ar && t.en)).toBe(true)
  })
  it('S308 review every 90 days; unused = 90 days without sign-in (or never, 14 days after creation)', () => {
    const now = new Date('2026-12-04T10:00:00Z')
    expect(reviewDue(null, now)).toBe(true)
    expect(reviewDue('2026-10-01T00:00:00Z', now)).toBe(false)
    expect(reviewDue('2026-09-01T00:00:00Z', now)).toBe(true)
    expect(unused(new Date('2026-08-01'), new Date('2025-01-01'), now)).toBe(true)
    expect(unused(new Date('2026-11-01'), new Date('2025-01-01'), now)).toBe(false)
    expect(unused(null, new Date('2026-11-30'), now)).toBe(false)
    expect(unused(null, new Date('2026-11-01'), now)).toBe(true)
  })
})
