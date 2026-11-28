import { describe, expect, it } from 'vitest'
import { REQUEST_DEFAULTS, checkRequest, freezeState, independentStudent, levelPosition, rankGroups, requestStats } from '@/lib/student-requests/rules'

const set = REQUEST_DEFAULTS
const base = { kind: 'FREEZE' as const, timing: 'CYCLE_END' as const, returnDate: '2026-12-20', targetGroupId: null, wantedMode: null }
const ctx = { today: '2026-11-28', freezesThisYear: 0, open: false }

describe('student requests (phase 2, owner 28/11)', () => {
  it('a freeze needs a future return day; limits and mid-month need a manager', () => {
    expect(checkRequest(base, ctx, set)).toEqual({ exceptions: [] })
    expect(checkRequest({ ...base, returnDate: null }, ctx, set).error).toBeTruthy()
    expect(checkRequest({ ...base, returnDate: '2026-11-28' }, ctx, set).error).toBeTruthy()
    expect(checkRequest({ ...base, returnDate: '2027-03-01' }, ctx, set).exceptions).toContain('FREEZE_TOO_LONG')
    expect(checkRequest(base, { ...ctx, freezesThisYear: 2 }, set).exceptions).toContain('FREEZE_TOO_MANY')
    expect(checkRequest({ ...base, kind: 'STOP', timing: 'NOW', returnDate: null }, ctx, set).exceptions).toEqual(['MID_CYCLE'])
    expect(checkRequest({ ...base, kind: 'STOP', timing: 'NOW', returnDate: null }, ctx, { ...set, allowMidCycle: true }).exceptions).toEqual([])
    expect(checkRequest(base, { ...ctx, open: true }, set).error).toBeTruthy()
    expect(checkRequest({ ...base, kind: 'CHANGE', returnDate: null }, ctx, set).error).toBeTruthy()
  })

  it('an adult (or a student with no parent) asks for himself', () => {
    expect(independentStudent({ age: 18, hasParent: true }, 18)).toBe(true)
    expect(independentStudent({ age: 15, hasParent: true }, 18)).toBe(false)
    expect(independentStudent({ age: 12, hasParent: false }, 18)).toBe(true)
  })

  it('return point and the closest groups first (more than 2 sessions ahead is not offered)', () => {
    expect(levelPosition(3, 8, 2)).toBe(18)
    const r = rankGroups([{ id: 'a', position: 25 }, { id: 'b', position: 18 }, { id: 'c', position: 16 }, { id: 'd', position: 19 }], 18)
    expect(r.map((x) => x.id)).toEqual(['b', 'd', 'c', 'a'])
    expect(r[0].fit).toBe('SAME_POINT')
    expect(r.find((x) => x.id === 'a')!.ok).toBe(false)
  })

  it('freeze timeline: reminder, then it becomes a stop after the grace days', () => {
    const f = { returnDate: '2026-12-10', returnedAt: null, expiredAt: null, remindedAt: null }
    expect(freezeState(f, '2026-12-01', set)).toBe('FROZEN')
    expect(freezeState(f, '2026-12-08', set)).toBe('REMIND')
    expect(freezeState({ ...f, remindedAt: new Date() }, '2026-12-12', set)).toBe('FROZEN')
    expect(freezeState({ ...f, remindedAt: new Date() }, '2026-12-18', set)).toBe('EXPIRE_NOW')
    expect(freezeState({ ...f, returnedAt: new Date() }, '2026-12-18', set)).toBe('BACK')
  })

  it('report shares', () => {
    expect(requestStats({ active: 90, frozen: 10, stopped: 5, returned: 3, leftInPeriod: 12 })).toEqual({ frozenPct: 10, stoppedPct: 4.8, returnPct: 25 })
  })
})
