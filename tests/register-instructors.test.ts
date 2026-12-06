import { describe, expect, it } from 'vitest'
import { instructorView } from '@/lib/register/instructors'

describe('registration د4 S426: meet your instructor (owner 6/12)', () => {
  const t = { id: 't1', firstName: 'Mohamed Ali', profilePicture: 'https://res.cloudinary.com/x/p.jpg' }
  it('first name only; no photo unless switched on', () => {
    expect(instructorView(t, new Set())).toEqual({ firstName: 'Mohamed', photoUrl: null })
    expect(instructorView(t, new Set(['t1']))).toEqual({ firstName: 'Mohamed', photoUrl: t.profilePicture })
  })
  it('switched on but no photo on file → no photo; no name → nothing', () => {
    expect(instructorView({ ...t, profilePicture: null }, new Set(['t1']))?.photoUrl).toBeNull()
    expect(instructorView({ ...t, firstName: '  ' }, new Set(['t1']))).toBeNull()
  })
})
