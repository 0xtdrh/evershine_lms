import { describe, expect, it } from 'vitest'
import { buildSchedule, checkEdited, DEFAULT_PLANS, invoiceDueDate, partsToRemind, planFor, planSchema, plansSettingsSchema, scheduleStatus } from '@/lib/installments/rules'

const two = DEFAULT_PLANS.company

describe('batch B (owner 5/12) — instalments with a schedule', () => {
  it('default plan = 2 × 50% (start + middle); the last part takes the rest', () => {
    expect(buildSchedule(1000, two, '2026-12-01', '2026-12-29')).toEqual([{ n: 1, amount: 500, dueDate: '2026-12-01' }, { n: 2, amount: 500, dueDate: '2026-12-15' }])
    const three = planSchema.parse({ parts: [{ percent: 33.33, when: 'START' }, { percent: 33.33, when: 'DAYS', days: 10 }, { percent: 33.34, when: 'DAYS', days: 20 }] })
    const s = buildSchedule(1000, three, '2026-12-01')
    expect(s.map((p) => p.amount)).toEqual([333.3, 333.3, 333.4])
    expect(s.map((p) => p.dueDate)).toEqual(['2026-12-01', '2026-12-11', '2026-12-21'])
    expect(buildSchedule(1000, two, '2026-12-01', null)[1].dueDate).toBe('2026-12-15')
  })
  it('plans must add up to 100%; group > level > company', () => {
    expect(planSchema.safeParse({ parts: [{ percent: 50, when: 'START' }, { percent: 40, when: 'MID' }] }).success).toBe(false)
    expect(planSchema.safeParse({ parts: [{ percent: 100, when: 'START' }] }).success).toBe(false)
    const lvl = { parts: [{ percent: 70, when: 'START' as const }, { percent: 30, when: 'MID' as const }] }
    const grp = { parts: [{ percent: 25, when: 'START' as const }, { percent: 75, when: 'MID' as const }] }
    const s = plansSettingsSchema.parse({ levels: { L1: lvl }, groups: { G1: grp } })
    expect(planFor(s, { groupId: 'G1', levelId: 'L1' }).from).toBe('GROUP')
    expect(planFor(s, { groupId: 'G2', levelId: 'L1' }).plan.parts[0].percent).toBe(70)
    expect(planFor(s, { groupId: 'G2', levelId: 'L2' }).from).toBe('COMPANY')
  })
  it('payments cover the parts in order; late / soon / upcoming', () => {
    const parts = buildSchedule(1000, two, '2026-12-01', '2026-12-29')
    const a = scheduleStatus(parts, 0, '2026-12-05')
    expect(a.parts.map((p) => p.state)).toEqual(['LATE', 'UPCOMING'])
    expect(a.lateAmount).toBe(500)
    const b = scheduleStatus(parts, 700, '2026-12-13')
    expect(b.parts.map((p) => [p.state, p.paid])).toEqual([['PAID', 500], ['PARTIAL', 200]])
    expect(b.next?.n).toBe(2)
    expect(scheduleStatus(parts, 1000, '2027-01-01').next).toBeNull()
    expect(invoiceDueDate(parts, 500, '2026-12-02')).toBe('2026-12-15')
  })
  it('a hand-edited schedule must add up and keep its dates in order', () => {
    expect(checkEdited([{ n: 1, amount: 600, dueDate: '2026-12-01' }, { n: 2, amount: 400, dueDate: '2026-12-20' }], 1000)).toBeNull()
    expect(checkEdited([{ n: 1, amount: 600, dueDate: '2026-12-01' }, { n: 2, amount: 300, dueDate: '2026-12-20' }], 1000)).toMatch(/total/)
    expect(checkEdited([{ n: 1, amount: 600, dueDate: '2026-12-21' }, { n: 2, amount: 400, dueDate: '2026-12-20' }], 1000)).toMatch(/order/)
  })
  it('reminders: due within N days, unpaid, once per part', () => {
    const st = scheduleStatus(buildSchedule(1000, two, '2026-12-01', '2026-12-29'), 500, '2026-12-12').parts
    expect(partsToRemind(st, new Set(), '2026-12-12', 3).map((p) => p.n)).toEqual([2])
    expect(partsToRemind(st, new Set([2]), '2026-12-12', 3)).toEqual([])
    expect(partsToRemind(st, new Set(), '2026-12-05', 3)).toEqual([])
  })
})
