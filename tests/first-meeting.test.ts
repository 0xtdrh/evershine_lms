import { describe, expect, it } from 'vitest'
import { firstMeetingDay } from '@/lib/groups/first-meeting'

describe('S2573: the first day a new group really meets', () => {
  it('opened on Saturday, meets on Friday → next Friday', () => {
    expect(firstMeetingDay('2026-12-26', [{ dayOfWeek: 5 }])).toBe('2027-01-01')
  })
  it('the start day is a session day → the same day; two days a week → the nearer one', () => {
    expect(firstMeetingDay('2026-12-25T00:00:00.000Z', [{ dayOfWeek: 5 }])).toBe('2026-12-25')
    expect(firstMeetingDay('2026-12-26', [{ dayOfWeek: 5 }, { dayOfWeek: 1 }])).toBe('2026-12-28')
  })
  it('no time yet → the start date as it is', () => {
    expect(firstMeetingDay('2026-12-26', [])).toBe('2026-12-26')
  })
})
