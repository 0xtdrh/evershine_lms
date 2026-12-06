import { describe, expect, it } from 'vitest'
import { bandOf, groupWishes, wishMatches, wishSchema } from '@/lib/register/wish'

describe('registration د4 S425: «when suits you?»', () => {
  it('time of day', () => {
    expect(bandOf('09:30')).toBe('MORNING')
    expect(bandOf('11:59')).toBe('MORNING')
    expect(bandOf('12:00')).toBe('AFTERNOON')
    expect(bandOf('16:59')).toBe('AFTERNOON')
    expect(bandOf('17:00')).toBe('EVENING')
    expect(bandOf('25:00')).toBeNull()
    expect(bandOf('x')).toBeNull()
  })
  const w = { levelId: 'L1', campusId: null, days: [6, 1], band: 'EVENING' as const }
  const g = { levelId: 'L1', campusId: 'c1', slots: [{ dayOfWeek: 6, time: '18:00' }], hasSeat: true }
  it('a group matches: same level, one of the days at the wished time, a seat; the wished branch when given', () => {
    expect(wishMatches(w, g)).toBe(true)
    expect(wishMatches(w, { ...g, hasSeat: false })).toBe(false)
    expect(wishMatches(w, { ...g, levelId: 'L2' })).toBe(false)
    expect(wishMatches(w, { ...g, slots: [{ dayOfWeek: 6, time: '10:00' }] })).toBe(false)
    expect(wishMatches(w, { ...g, slots: [{ dayOfWeek: 3, time: '18:00' }] })).toBe(false)
    expect(wishMatches({ ...w, campusId: 'c2' }, g)).toBe(false)
    expect(wishMatches({ ...w, campusId: 'c1' }, g)).toBe(true)
  })
  it('staff view groups the same level + day + time', () => {
    const rows = groupWishes([w, { ...w, days: [6] }, { ...w, levelId: 'L2', days: [2], band: 'MORNING' }])
    expect(rows[0]).toEqual({ levelId: 'L1', day: 6, band: 'EVENING', count: 2 })
    expect(rows.find((r) => r.day === 1)?.count).toBe(1)
  })
  it('input: at least one day, a real band', () => {
    expect(wishSchema.safeParse({ person: 'm:abc', slug: 'robots', days: [], band: 'EVENING' }).success).toBe(false)
    expect(wishSchema.safeParse({ person: 'm:abc', slug: 'robots', days: [6], band: 'NIGHT' }).success).toBe(false)
    expect(wishSchema.safeParse({ person: 'm:abc', slug: 'robots', days: [6], band: 'EVENING' }).success).toBe(true)
  })
})
