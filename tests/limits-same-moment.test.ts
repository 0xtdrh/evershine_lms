import { beforeEach, describe, expect, it, vi } from 'vitest'

// S2639 / S2640: a limit that looks first and writes after lets every request of the same moment through
type Row = { id: string; createdAt: Date; key?: string; identifier?: string; ip?: string }
const db = vi.hoisted(() => {
  const table = () => {
    const rows: Record<string, unknown>[] = []
    let n = 0
    const fits = (r: Record<string, unknown>, w: Record<string, unknown>) =>
      Object.entries(w).every(([k, v]) => (k === 'createdAt' ? (r.createdAt as Date) >= (v as { gte: Date }).gte : r[k] === v))
    const later = () => new Promise((r) => setTimeout(r, 1)) // every answer takes a moment, like a database
    return {
      rows,
      findMany: async ({ where, take }: { where: Record<string, unknown>; take: number }) => { await later(); return rows.filter((r) => fits(r, where)).slice(0, take) },
      count: async ({ where }: { where: Record<string, unknown> }) => { await later(); return rows.filter((r) => fits(r, where)).length },
      create: async ({ data }: { data: Record<string, unknown> }) => { await later(); const row = { id: `r${++n}`, createdAt: new Date(), ...data }; rows.push(row); return row },
      deleteMany: async ({ where }: { where: Record<string, unknown> }) => {
        await later()
        if (!where.id && !where.identifier) return { count: 0 } // the daily tidy-up
        for (let i = rows.length - 1; i >= 0; i--) if (fits(rows[i], where)) rows.splice(i, 1)
        return { count: 1 }
      },
    }
  }
  return { rateLimitHit: table(), loginAttempt: table() }
})
vi.mock('@/lib/prisma', () => ({ prisma: db }))
vi.mock('@/lib/security/alerts', () => ({ securityAlert: vi.fn() }))

import { clearLoginFailures, dropLoginTry, isLoginLocked, MAX_FAILS_PER_ACCOUNT, MAX_FAILS_PER_DEVICE, openLoginTry, recordLoginFailure } from '@/lib/login-throttle'
import { rateLimit } from '@/lib/rate-limit-db'

const times = <T>(n: number, f: (i: number) => Promise<T>) => Promise.all(Array.from({ length: n }, (_, i) => f(i)))
beforeEach(() => { db.rateLimitHit.rows.length = 0; db.loginAttempt.rows.length = 0 })

describe('S2639: a limit holds for requests of the same moment', () => {
  it('40 at once never pass a limit of 5', async () => {
    const r = await times(40, () => rateLimit('k', 5, 60_000))
    expect(r.filter((x) => x.ok).length).toBeLessThanOrEqual(5)
    expect(db.rateLimitHit.rows.length).toBeLessThanOrEqual(5) // the refused ones do not keep the door shut
  })
  it('one by one: exactly the limit, and as many at once as the limit all pass', async () => {
    const one: boolean[] = []
    for (let i = 0; i < 7; i++) one.push((await rateLimit('a', 5, 60_000)).ok)
    expect(one).toEqual([true, true, true, true, true, false, false])
    expect((await times(5, () => rateLimit('b', 5, 60_000))).every((x) => x.ok)).toBe(true)
  })
})

describe('S2640: wrong passwords of the same moment count each other', () => {
  const guess = async (key: string, ip: string) => {
    if (await isLoginLocked(key, ip)) return false
    const t = await openLoginTry(key, ip)
    if (!t) return false
    await recordLoginFailure(key, ip, t.id)
    return true
  }
  it('one device', async () => {
    expect((await times(12, () => guess('mum', '1.1.1.1'))).filter(Boolean).length).toBeLessThanOrEqual(MAX_FAILS_PER_DEVICE)
  })
  it('many devices on one account', async () => {
    expect((await times(40, (i) => guess('mum', `1.1.1.${i}`))).filter(Boolean).length).toBeLessThanOrEqual(MAX_FAILS_PER_ACCOUNT)
  })
  it('one by one: five are looked at, a wrong one is counted once', async () => {
    const r: boolean[] = []
    for (let i = 0; i < 7; i++) r.push(await guess('dad', '2.2.2.2'))
    expect(r).toEqual([true, true, true, true, true, false, false])
    expect((db.loginAttempt.rows as Row[]).length).toBe(5)
  })
  it('a right sign-in, or one that only misses the app code, leaves nothing behind', async () => {
    const a = await openLoginTry('kid', '3.3.3.3'); await clearLoginFailures('kid')
    const b = await openLoginTry('kid', '3.3.3.3'); await dropLoginTry(b!.id)
    expect(a).not.toBeNull()
    expect(db.loginAttempt.rows.length).toBe(0)
  })
  it('a computer room of 25 children signs in at once', async () => {
    expect((await times(25, (i) => openLoginTry(`child${i}`, '4.4.4.4'))).every(Boolean)).toBe(true)
  })
})
