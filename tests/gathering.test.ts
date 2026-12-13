import { describe, expect, it } from 'vitest'
import { bestSolution, GATHER_DEFAULTS, gatherSettingsSchema, monthEndPlan, riskOf, waitStage, whoToAsk } from '@/lib/groups/gathering-rules'

const plan = (min: number | null, count: number, runIfMissing = 1, on = true) => monthEndPlan({ on, min, count, runIfMissing })

describe('incomplete group at month end', () => {
  it('only a group with a minimum waits', () => {
    expect(plan(null, 1)).toBe('NORMAL')
    expect(plan(3, 3)).toBe('NORMAL')
    expect(plan(3, 4)).toBe('NORMAL')
    expect(plan(3, 0)).toBe('NORMAL')
    expect(plan(4, 2, 1, false)).toBe('NORMAL')
  })
  it('missing one starts and is filled meanwhile; missing more waits; one child alone never runs', () => {
    expect(plan(3, 2)).toBe('RUN')
    expect(plan(4, 2)).toBe('HOLD')
    expect(plan(2, 1)).toBe('HOLD')
    expect(plan(3, 2, 0)).toBe('HOLD')
  })
  it('early alert: no answer counts as continuing', () => {
    expect(riskOf({ yes: 1, no: 2, pending: 1 }, 3)).toEqual({ expected: 2, missing: 1, atRisk: true })
    expect(riskOf({ yes: 1, no: 0, pending: 2 }, 3).atRisk).toBe(false)
    expect(riskOf({ yes: 0, no: 5, pending: 0 }, null).atRisk).toBe(false)
  })
  it('asks the oldest waiting first, once each, never more than the empty seats', () => {
    const e = (id: string, studentId: string, d: number) => ({ id, studentId, createdAt: new Date(2026, 0, d) })
    const line = [e('c', 's3', 3), e('a', 's1', 1), e('b', 's2', 2), e('d', 's2', 4)]
    const ids = (i: Parameters<typeof whoToAsk>[1]) => whoToAsk(line, i).map((x) => x.id)
    expect(ids({ missing: 2, openOffers: 0, asked: [], inGroup: [] })).toEqual(['a', 'b'])
    expect(ids({ missing: 2, openOffers: 1, asked: ['a'], inGroup: [] })).toEqual(['b'])
    expect(ids({ missing: 2, openOffers: 2, asked: [], inGroup: [] })).toEqual([])
    expect(ids({ missing: 9, openOffers: 0, asked: [], inGroup: ['s1'] })).toEqual(['b', 'c'])
  })
  it('the wait: the last day still counts, then due, then late', () => {
    expect(waitStage('2026-12-20', '2026-12-20')).toBe('WAIT')
    expect(waitStage('2026-12-21', '2026-12-20')).toBe('DUE')
    expect(waitStage('2026-12-23', '2026-12-20')).toBe('LATE')
  })
  it('suggests one step', () => {
    const b = { missing: 2, openOffers: 0, waiting: 0, canJoin: 0, former: 0, due: false, startAllowed: false }
    expect(bestSolution({ ...b, waiting: 2 })).toBe('FILL')
    expect(bestSolution({ ...b, waiting: 1, canJoin: 1 })).toBe('JOIN')
    expect(bestSolution({ ...b, former: 3 })).toBe('CALL')
    expect(bestSolution({ ...b, due: true, startAllowed: true })).toBe('START')
    expect(bestSolution(b)).toBe('DECIDE')
  })
  it('settings', () => {
    expect(gatherSettingsSchema.safeParse(GATHER_DEFAULTS).success).toBe(true)
    expect(gatherSettingsSchema.safeParse({ ...GATHER_DEFAULTS, maxWaitDays: 0 }).success).toBe(false)
  })
})
