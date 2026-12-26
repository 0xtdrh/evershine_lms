import { describe, expect, it } from 'vitest'
import { afterFailure, readKept, withoutSeen } from '@/lib/attendance/offline'
import { keptFor, staleFor, worthKeeping } from '@/lib/ui/kept-text'
import { usableCopy } from '@/lib/ui/work-copy'

const NOW = Date.parse('2027-01-10T10:00:00Z'), H = 3_600_000
describe('2-هـ: nothing typed is lost', () => {
  it('attendance kept with no internet: only its owner, a week at most', () => {
    const k = JSON.stringify({ uid: 'u1', classSectionId: 'g', date: '2027-01-10', label: 'A', at: NOW, body: '{}' })
    expect(readKept(k, 'u1', NOW + H)).not.toBeNull()
    expect([readKept(k, 'u2', NOW), readKept(k, 'u1', NOW + 8 * 24 * H), readKept('{bad', 'u1', NOW)]).toEqual([null, null, null])
  })
  it('a dead line or a busy server waits; a refusal is said; somebody else’s marks are asked about', () => {
    expect([0, 401, 429, 503].map((s) => afterFailure(s, ''))).toEqual(['WAIT', 'WAIT', 'WAIT', 'WAIT'])
    expect([afterFailure(409, 'ATT_NEWER'), afterFailure(409, 'MONTH_LOCKED'), afterFailure(403, '')]).toEqual(['NEWER', 'REFUSED', 'REFUSED'])
    expect(JSON.parse(withoutSeen('{"a":1,"seen":{"x":"PRESENT"}}'))).toEqual({ a: 1 })
  })
  it('typed text: the same person on the same page within 12 hours; anybody else’s goes away', () => {
    const k = JSON.stringify({ uid: 'u1', path: '/a', at: NOW, fields: [{ label: 'n', text: 'x' }] })
    expect(keptFor(k, 'u1', '/a', NOW + H)?.fields.length).toBe(1)
    expect([keptFor(k, 'u1', '/b', NOW), keptFor(k, 'u2', '/a', NOW), keptFor(k, 'u1', '/a', NOW + 13 * H)]).toEqual([null, null, null])
    expect([staleFor(k, 'u1', NOW), staleFor(k, 'u2', NOW), staleFor(null, 'u1', NOW)]).toEqual([false, true, false])
    expect([worthKeeping('ok'), worthKeeping('a real sentence')]).toEqual([false, true])
  })
  it('homework / quiz copy: used only when newer than the server’s', () => {
    const c = JSON.stringify({ at: NOW, value: ['hello'] })
    expect(usableCopy(c, null, NOW)).toEqual(['hello'])
    expect(usableCopy(c, new Date(NOW - 10_000).toISOString(), NOW)).toEqual(['hello'])
    expect(usableCopy(c, new Date(NOW + 1000).toISOString(), NOW)).toBeNull()
    expect(usableCopy(c, null, NOW + 15 * 24 * H)).toBeNull()
  })
})
