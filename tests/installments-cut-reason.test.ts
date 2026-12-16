import { describe, expect, it } from 'vitest'
import { cutText } from '@/components/fees/InstallmentsPanel'

// S1051 (owner 16/12): a part that was taken off says why
describe('reason under a part that was taken off', () => {
  it('a move to another group names the group', () => {
    const t = cutText({ why: 'TRANSFER', day: '2026-12-16', toGroup: 'Explorer A' })
    expect(t).toContain('Explorer A')
  })
  it('a move without a group name still says it moved', () => {
    expect(cutText({ why: 'TRANSFER', day: '2026-12-16', toGroup: null })).toMatch(/another group|جروب تاني/)
  })
  it('anything else = the total went down', () => {
    expect(cutText({ why: 'TOTAL' })).toMatch(/total went down|الفاتورة قلّ/)
    expect(cutText(null)).toMatch(/total went down|الفاتورة قلّ/)
  })
})
