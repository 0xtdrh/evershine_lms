import { describe, expect, it } from 'vitest'
import { groupBaseName, nextMonthName } from '@/lib/groups/next-name'

describe("next month's group name", () => {
  it('a first group gets the level and the month', () => {
    expect(nextMonthName('Builders 1', 'Level 1', 2)).toBe('Builders 1 — Level 1 (2)')
  })
  it('the old month part is replaced, never piled up', () => {
    expect(nextMonthName('Builders 1 — Level 1 (2)', 'Level 2', 1)).toBe('Builders 1 — Level 2 (1)')
    expect(nextMonthName('Pro — Level 1 (2) — Level 2 (1) #2', 'Level 2', 2)).toBe('Pro — Level 2 (2)')
  })
  it("the team's own words stay", () => {
    expect(groupBaseName('روبوت — السبت')).toBe('روبوت — السبت')
    expect(groupBaseName('Kids (A)')).toBe('Kids (A)')
  })
})
