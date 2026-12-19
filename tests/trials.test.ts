import { describe, expect, it } from 'vitest'
import { canFill, enjoyLine, fitLine, needsTeacher, pickGroup, rankGroups, reportMessage, sameChild, suggestLevel, trialCreateSchema, trialFillSchema, trialPhone } from '@/lib/trials/rules'

describe('S1287 smart trial lesson — rules', () => {
  const levels = [{ id: 'L2', order: 2 }, { id: 'L1', order: 1 }, { id: 'L3', order: 3 }]
  it('suggests one level lower / higher / the same', () => {
    expect(suggestLevel(levels, 'L2', 'EASIER')).toBe('L1')
    expect(suggestLevel(levels, 'L2', 'STRONG')).toBe('L3')
    expect(suggestLevel(levels, 'L2', 'RIGHT')).toBe('L2')
    expect(suggestLevel(levels, 'L1', 'EASIER')).toBe('L1')
    expect(suggestLevel(levels, 'L3', 'STRONG')).toBe('L3')
    expect(suggestLevel(levels, 'X', 'STRONG')).toBe('X')
  })
  it('offers a group with a seat in the same place first, then the soonest', () => {
    const g = (id: string, campusId: string, free: number | null, nextDate: string | null) => ({ id, campusId, free, started: true, nextDate })
    expect(pickGroup([g('a', 'other', 5, '2026-12-19'), g('b', 'mine', 1, '2026-12-25')], 'mine')?.id).toBe('b')
    expect(pickGroup([g('a', 'mine', 0, '2026-12-19'), g('b', 'other', 2, '2026-12-25')], 'mine')?.id).toBe('b')
    expect(pickGroup([g('a', 'mine', 3, '2026-12-25'), g('b', 'mine', null, '2026-12-20')], 'mine')?.id).toBe('b')
    expect(pickGroup([g('a', 'mine', 0, null)], 'mine')).toBeNull()
  })
  it('family sentences never say «weak»', () => {
    for (const ar of [true, false]) {
      for (const f of ['STRONG', 'RIGHT', 'EASIER'] as const) expect(fitLine(f, ar)).not.toMatch(/ضعيف|weak/i)
      for (const e of [1, 2, 3]) expect(enjoyLine(e, ar)).not.toMatch(/ضعيف|weak|bad/i)
    }
  })
  it('message names the child (first name) and carries the link', () => {
    const m = reportMessage({ childName: 'Omar Ali', parentName: 'Sara', url: 'https://x/trial/abc' })
    expect(m).toContain('Omar'); expect(m).not.toContain('Ali'); expect(m).toContain('https://x/trial/abc'); expect(m).toContain('Sara')
  })
  it('only the assigned instructor or the team fills it; never a cancelled one', () => {
    expect(canFill({ teacherUserId: 'u1', status: 'BOOKED' }, { id: 'u1', staff: false })).toBe(true)
    expect(canFill({ teacherUserId: 'u1', status: 'BOOKED' }, { id: 'u2', staff: false })).toBe(false)
    expect(canFill({ teacherUserId: null, status: 'BOOKED' }, { id: 'u2', staff: true })).toBe(true)
    expect(canFill({ teacherUserId: 'u1', status: 'CANCELLED' }, { id: 'u1', staff: true })).toBe(false)
  })
  it('checks the forms', () => {
    const ok = { childName: 'Omar', phone: '0101 234 5678', campusId: 'c', levelId: 'l', date: '2026-12-20' }
    expect(trialCreateSchema.safeParse(ok).success).toBe(true)
    expect(trialCreateSchema.safeParse({ ...ok, phone: '065 3456789' }).success).toBe(false)
    expect(trialCreateSchema.safeParse({ ...ok, date: '20/12/2026' }).success).toBe(false)
    expect(trialFillSchema.safeParse({ fit: 'RIGHT', enjoy: 3, strength: 'built it alone' }).success).toBe(true)
    expect(trialFillSchema.safeParse({ fit: 'RIGHT', enjoy: 4, strength: 'built it alone' }).success).toBe(false)
    expect(trialFillSchema.safeParse({ fit: 'RIGHT', enjoy: 2, strength: 'ok' }).success).toBe(false)
  })
  it('S1341: the desk is asked for an instructor from the day before, only while booked', () => {
    const t = { teacherUserId: null, status: 'BOOKED', date: '2026-12-20' }
    expect(needsTeacher(t, '2026-12-20')).toBe(true)
    expect(needsTeacher(t, '2026-12-19')).toBe(false)
    expect(needsTeacher({ ...t, teacherUserId: 'u' }, '2026-12-20')).toBe(false)
    expect(needsTeacher({ ...t, status: 'CANCELLED' }, '2026-12-20')).toBe(false)
  })
  it('S1342: the next group with a seat follows the first one; full ones are left out', () => {
    const g = (id: string, campusId: string, free: number | null, nextDate: string) => ({ id, campusId, free, started: true, nextDate })
    expect(rankGroups([g('far', 'other', 9, '2026-12-19'), g('b', 'mine', 2, '2026-12-25'), g('a', 'mine', 1, '2026-12-20'), g('x', 'mine', 0, '2026-12-19')], 'mine').map((x) => x.id)).toEqual(['a', 'b', 'far'])
  })
  it('S1343: the same child whatever the writing; the same mobile in any form', () => {
    expect(sameChild('أحمد علي', 'احمد محمد')).toBe(true)
    expect(sameChild('Omar Ali', ' omar')).toBe(true)
    expect(sameChild('Omar', 'Sara')).toBe(false)
    expect(sameChild('', '')).toBe(false)
    for (const p of ['01012345678', '+201012345678', '201012345678', '1012345678']) expect(trialPhone(p)).toBe('01012345678')
  })
})
