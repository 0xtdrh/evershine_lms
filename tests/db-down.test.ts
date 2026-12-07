import { describe, expect, it } from 'vitest'
import { dbDownRecently, isDbDownError, noteDbDown } from '@/lib/db/down'

describe('S336 database down', () => {
  it('knows a connection error from a bad query', () => {
    expect(isDbDownError({ code: 'P1001', message: "Can't reach database server at `127.0.0.1:3410`" })).toBe(true)
    expect(isDbDownError({ errorCode: 'P1017' })).toBe(true)
    expect(isDbDownError({ name: 'PrismaClientInitializationError', message: 'x' })).toBe(true)
    expect(isDbDownError(new Error('connect ECONNREFUSED 127.0.0.1:3410'))).toBe(true)
    expect(isDbDownError({ code: 'P2002', message: 'Unique constraint failed' })).toBe(false)
    expect(isDbDownError(new Error('Invalid value for argument `status`'))).toBe(false)
    expect(isDbDownError(null)).toBe(false)
  })

  it('remembers a down database for a few seconds only', () => {
    noteDbDown()
    expect(dbDownRecently()).toBe(true)
    expect(dbDownRecently(Date.now() + 16_000)).toBe(false)
  })
})
