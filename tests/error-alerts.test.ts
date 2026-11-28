import { describe, expect, it } from 'vitest'
import { cleanMessage, errorSignature, ignorableClientError, routeFromStack, shouldNotify, MAX_ALERTS_PER_HOUR } from '@/lib/errors/rules'
import { idleState, warnSeconds } from '@/lib/security/idle'

describe('error alerts (Phase 1, 28/11)', () => {
  it('never keeps secrets or personal details', () => {
    const m = cleanMessage('connect mysql://avnadmin:pw@host:3306/db failed; password=abc token: xyz for ali@x.com 01012345678')
    expect(m).not.toMatch(/avnadmin|pw@|abc|xyz|ali@x\.com|01012345678/)
    expect(cleanMessage(new TypeError('x is undefined'))).toBe('TypeError: x is undefined')
    expect(cleanMessage('')).toBe('Unknown error')
  })

  it('the same error in another row / student counts as one', () => {
    const a = errorSignature('API', '/api/groups/cmabcdefghijklmnopqrstuv/students', 'Row 15 failed for "Ali"')
    const b = errorSignature('API', '/api/groups/cmzyxwvutsrqponmlkjihgfe/students', 'Row 99 failed for "Omar"')
    expect(a).toBe(b)
    expect(errorSignature('CLIENT', '/x', 'm')).not.toBe(errorSignature('API', '/x', 'm'))
  })

  it('tells the first time, then at most every 6 hours, and never floods', () => {
    const now = new Date('2026-11-28T12:00:00Z')
    expect(shouldNotify(null, now, 0)).toBe(true)
    expect(shouldNotify(new Date('2026-11-28T08:00:00Z'), now, 0)).toBe(false)
    expect(shouldNotify(new Date('2026-11-28T05:59:00Z'), now, 0)).toBe(true)
    expect(shouldNotify(null, now, MAX_ALERTS_PER_HOUR)).toBe(false)
  })

  it('reads the API route from a stack (Windows and Linux paths)', () => {
    expect(routeFromStack('Error\n    at x (D:\\app\\.next\\server\\app\\api\\groups\\[id]\\route.js:1:2)')).toBe('/api/groups/[id]')
    expect(routeFromStack('Error\n    at y (/var/task/.next/server/app/api/fees/route.js:9:1)')).toBe('/api/fees')
    expect(routeFromStack('Error\n    at z (/x/lib/foo.js:1:1)')).toBe('api')
  })

  it('screen errors that are not bugs are ignored', () => {
    expect(ignorableClientError('ChunkLoadError: Loading chunk 12 failed')).toBe(true)
    expect(ignorableClientError('TypeError: Failed to fetch')).toBe(true)
    expect(ignorableClientError("TypeError: Cannot read properties of undefined (reading 'map')")).toBe(false)
  })
})

describe('idle sign-out warning (Phase 1, 28/11)', () => {
  it('warns in the last minute with the seconds left, then signs out', () => {
    expect(warnSeconds(30)).toBe(60)
    expect(warnSeconds(1)).toBe(20)
    expect(idleState(28 * 60_000, 30)).toEqual({ state: 'OK' })
    expect(idleState(29 * 60_000 + 15_000, 30)).toEqual({ state: 'WARN', secondsLeft: 45 })
    expect(idleState(30 * 60_000, 30)).toEqual({ state: 'OUT' })
    expect(idleState(999_999_999, 0)).toEqual({ state: 'OK' })
  })
})

describe('hashKey', () => {
  it('48 hex, stable, different for different text', async () => {
    const { hashKey } = await import('@/lib/errors/rules')
    expect(hashKey('a')).toMatch(/^[0-9a-f]{48}$/)
    expect(hashKey('a')).toBe(hashKey('a'))
    expect(hashKey('a')).not.toBe(hashKey('b'))
  })
})
