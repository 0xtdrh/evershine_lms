import { describe, expect, it } from 'vitest'
import { challengeSchema, groupsRace, makeTeams, progressOf, thisWeek } from '@/lib/nova/challenges-rules'

describe('G2 challenges, teams, groups race', () => {
  const rows = [{ source: 'ATTENDANCE', xp: 20, day: '2026-12-20' }, { source: 'ATTENDANCE', xp: 20, day: '2026-12-22' }, { source: 'DAILY', xp: 10, day: '2026-12-22' }, { source: 'DAILY', xp: 10, day: '2026-12-22' }, { source: 'STAR', xp: 30, day: '2026-12-30' }]
  it('progress counts only inside the dates and the right sources', () => {
    expect(progressOf('ATTENDANCE', rows, '2026-12-20', '2026-12-26')).toBe(2)
    expect(progressOf('XP', rows, '2026-12-20', '2026-12-26')).toBe(60)
    expect(progressOf('DAILY', rows, '2026-12-20', '2026-12-26')).toBe(1)
    expect(progressOf('STARS', rows, '2026-12-20', '2026-12-26')).toBe(0)
    expect(progressOf('CLAIM', rows, '2026-12-20', '2026-12-26')).toBe(0)
  })
  it('a family challenge must be «we did it»; end after start', () => {
    const base = { kind: 'WEEKLY', titleAr: 'تحدي', metric: 'XP', target: 10, scope: 'COMPANY', fromDate: '2026-12-20', toDate: '2026-12-26' }
    expect(challengeSchema.safeParse(base).success).toBe(true)
    expect(challengeSchema.safeParse({ ...base, kind: 'FAMILY' }).success).toBe(false)
    expect(challengeSchema.safeParse({ ...base, toDate: '2026-12-01' }).success).toBe(false)
  })
  it('teams: same month same teams, every child once, sizes differ by 1 at most', () => {
    const ids = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h', 'i']
    const t1 = makeTeams(ids, 'g1', '2026-12', 4), t2 = makeTeams([...ids].reverse(), 'g1', '2026-12', 4)
    expect(JSON.stringify(t1)).toBe(JSON.stringify(t2))
    expect(t1.flatMap((t) => t.members).sort()).toEqual(ids)
    const sizes = t1.map((t) => t.members.length)
    expect(Math.max(...sizes) - Math.min(...sizes)).toBeLessThanOrEqual(1)
    expect(JSON.stringify(makeTeams(ids, 'g1', '2027-01', 4))).not.toBe(JSON.stringify(t1))
  })
  it('groups race = average per child; small group not behind', () => {
    const r = groupsRace([{ groupId: 'A', name: 'A', children: 10, xp: 1000 }, { groupId: 'B', name: 'B', children: 3, xp: 450 }, { groupId: 'C', name: 'C', children: 0, xp: 0 }])
    expect(r.map((x) => x.groupId)).toEqual(['B', 'A'])
    expect(r[1].toNext).toBe(50)
  })
  it('the Egyptian week starts on Saturday', () => {
    expect(thisWeek('2026-12-22')).toEqual({ from: '2026-12-19', to: '2026-12-25' })
    expect(thisWeek('2026-12-19').from).toBe('2026-12-19')
  })
})
