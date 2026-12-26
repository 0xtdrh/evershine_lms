/**
 * FB18 (22/12): the parents' calendar (/api/public/calendar/<token>.ics, a SERVER route) called sessionOfLabel → L(),
 * which lives in a client module and throws on the server → the calendar answered 500. Server code uses sessionOfLabelIn.
 */
import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { sessionOfLabelIn } from '@/lib/groups/session-label'

describe('session label on the server', () => {
  it('words', () => {
    expect(sessionOfLabelIn('ar', 2, 4)).toBe('حصة 2 من 4')
    expect(sessionOfLabelIn('ar', 5, 4)).toMatch(/^حصة زيادة \(5 — الشهر 4 /)
    expect(sessionOfLabelIn('en', 5, 4)).toBe('extra session (5 — the month had 4)')
    expect(sessionOfLabelIn('ar', 3, null)).toBe('حصة 3')
    expect(sessionOfLabelIn('ar', 0, 4)).toBe('')
  })
  it('the calendar route never calls the screen helper', () => {
    const src = readFileSync(join(process.cwd(), 'app/api/public/calendar/[token]/route.ts'), 'utf8')
    expect(src).not.toMatch(/sessionOfLabel\(/)
    expect(src).toMatch(/sessionOfLabelIn\('ar'/)
  })
})
