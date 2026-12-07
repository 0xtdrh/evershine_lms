import { describe, expect, it } from 'vitest'
import { attendanceFromLive, clampStep, classCode, cleanCode, deviceState, lateMinutes, liveSteps, nameFree, shortName } from '@/lib/live/rules'

describe('item 8-أ live classroom — pure rules', () => {
  it('a 6-digit code that never starts with 0; typed codes keep digits only', () => {
    let i = 0
    const seq = [0, 0, 0.99, 0.5, 0.1, 0.25]
    expect(classCode(() => seq[i++ % seq.length])).toBe('109512')
    expect(cleanCode(' 48 29-13x7')).toBe('482913')
  })
  it('steps = parts students may see, in order; the step stays inside the lesson', () => {
    const s = liveSteps([{ id: 'b', order: 2, audience: 'BOTH' }, { id: 'n', order: 1, audience: 'INSTRUCTOR' }, { id: 'a', order: 0, audience: 'STUDENT' }])
    expect(s.map((x) => x.id)).toEqual(['a', 'b'])
    expect([clampStep(-1, 2), clampStep(5, 2), clampStep(1, 2), clampStep(3, 0)]).toEqual([0, 1, 1, 0])
  })
  it('names on the projector: first name + initial; one device per name', () => {
    expect(shortName('Youssef', 'Ali')).toBe('Youssef A.')
    expect(shortName('Mona', '')).toBe('Mona')
    expect([nameFree(null, 'd1'), nameFree({ deviceKey: 'd1' }, 'd1'), nameFree({ deviceKey: 'd2' }, 'd1'), nameFree({ deviceKey: null }, 'd1'), nameFree({ deviceKey: null, viaAccount: true }, 'd1')]).toEqual([true, true, false, true, false])
  })
  it('late minutes after a 5-minute grace', () => {
    const s = new Date('2026-12-03T16:00:00Z')
    expect([lateMinutes(s, new Date('2026-12-03T16:04:00Z')), lateMinutes(s, new Date('2026-12-03T16:12:30Z'))]).toEqual([0, 12])
  })
  it('the wall of devices', () => {
    const now = new Date('2026-12-03T16:10:00Z')
    const j = (o: Partial<{ approved: boolean; lastSeenAt: Date; hidden: boolean; step: number | null }>) => ({ approved: true, lastSeenAt: new Date(now.getTime() - 5000), hidden: false, step: 3, ...o })
    expect([deviceState(j({ approved: false }), now, 3), deviceState(j({ lastSeenAt: new Date(now.getTime() - 40_000) }), now, 3), deviceState(j({ hidden: true }), now, 3), deviceState(j({ step: 1 }), now, 3), deviceState(j({}), now, 3)])
      .toEqual(['WAITING', 'GONE', 'AWAY', 'BEHIND', 'FOLLOWING'])
  })
  it('attendance from the live class: approved joiners present (late if late), the rest absent', () => {
    const rows = attendanceFromLive([{ id: 'e1', studentId: 's1' }, { id: 'e2', studentId: 's2' }, { id: 'e3', studentId: 's3' }], [{ studentId: 's1', approved: true, late: 0 }, { studentId: 's2', approved: true, late: 9 }, { studentId: 's3', approved: false, late: 0 }])
    expect(rows.map((r) => r.status)).toEqual(['PRESENT', 'LATE', 'ABSENT'])
  })
})
