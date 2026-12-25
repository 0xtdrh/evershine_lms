/** Night 25/12: one press = one save (lib/http/once.ts). The table is a small one in memory with the same unique key. */
import { NextRequest } from 'next/server'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type Row = { key: string; userId: string; route: string; bodyHash: string; status: string; httpStatus?: number; answer?: string | null; createdAt: Date }
const h = vi.hoisted(() => ({ rows: new Map<string, unknown>(), user: { id: 'u1' } as { id: string } | null, noTable: false, may: true }))
vi.mock('@/lib/auth', () => ({ auth: async () => (h.user ? { user: { ...h.user, role: 'ACCOUNTANT' } } : null) }))
vi.mock('@/lib/prisma', () => {
  const rows = h.rows as Map<string, Row>
  const gone = () => { if (h.noTable) throw Object.assign(new Error('no table'), { code: 'P2021' }) }
  return { prisma: { requestOnce: {
    findUnique: async ({ where }: { where: { key: string } }) => { gone(); return rows.get(where.key) ?? null },
    create: async ({ data }: { data: Row }) => { gone(); if (rows.has(data.key)) throw Object.assign(new Error('unique'), { code: 'P2002' }); rows.set(data.key, data) },
    updateMany: async ({ where, data }: { where: { key: string }; data: Partial<Row> }) => { const r = rows.get(where.key); if (r) rows.set(where.key, { ...r, ...data }) },
    deleteMany: async ({ where }: { where: { key: string; bodyHash?: string; createdAt?: { lt: Date } } }) => { const r = rows.get(where.key); if (r && (!where.bodyHash || r.bodyHash === where.bodyHash) && (!where.createdAt || r.createdAt < where.createdAt.lt)) rows.delete(where.key) },
  } } }
})

import { ALIVE_MS, rowKey, seal, unseal, withMark, withOnce as once, type Replay } from '@/lib/http/once'
import { ENDED_HEADER, goodKey, KEY_LIFE_MS, KEEP_DAYS, newRequestKey, ONCE_HEADER, ONCE_ROUTES, pressEnded, savesOnce, withoutSecrets } from '@/lib/http/once-rules'

const rows = h.rows as Map<string, Row>
const may = vi.fn((_: Replay) => h.may)
const withOnce = (f: (r: NextRequest) => Promise<Response>) => once(f, may)
const K = 'a'.repeat(32), K2 = 'b'.repeat(32)
const req = (key: string | null, body = '{"amount":50}', path = '/api/fees/i1/payments') => new NextRequest(`http://localhost${path}`, { method: 'POST', headers: { 'content-type': 'application/json', ...(key ? { [ONCE_HEADER]: key } : {}) }, body })
const ok = (n: number) => Response.json({ success: true, data: { id: `pay${n}`, notPaid: 0, setupToken: 'x' } }, { status: 201 })
const code = async (r: Response) => (await r.json()).error?.code

describe('the list of protected addresses the browser knows', () => {
  it('is the routes with withOnce(), all of them and no other', async () => {
    const { readdirSync, readFileSync } = await import('fs')
    const found = (readdirSync('app/api', { recursive: true }) as string[]).map((f) => f.replace(/\\/g, '/')).filter((f) => f.endsWith('route.ts') && readFileSync(`app/api/${f}`, 'utf8').includes('export const POST = withOnce('))
      .map((f) => `/api/${f.replace(/\/route\.ts$/, '')}`.replace(/\[[^\]]+\]/g, '[id]'))
    expect(found.sort()).toEqual([...ONCE_ROUTES].sort())
    expect(savesOnce('/api/fees/i1/pay?x=1')).toBe(true); expect(savesOnce('/api/fees/i1/pay/x')).toBe(false); expect(savesOnce('/api/students')).toBe(false)
  })
})

describe('withOnce', () => {
  let saved = 0
  const pay = withOnce(async (r: NextRequest) => { await r.json(); await new Promise((x) => setTimeout(x, 30)); return ok(++saved) })
  beforeEach(() => { rows.clear(); saved = 0; h.user = { id: 'u1' }; h.noTable = false; h.may = true; may.mockClear(); vi.spyOn(console, 'error').mockImplementation(() => undefined) })

  it('the same key twice at the same moment, and again later: saved once, the same answer, nothing secret kept', async () => {
    const all = await Promise.all([pay(req(K)), pay(req(K)), pay(req(K))])
    const later = await pay(req(K))
    expect(saved).toBe(1)
    for (const r of [...all, later]) { expect(r.status).toBe(201); expect((await r.json()).data).toMatchObject({ id: 'pay1', notPaid: 0 }) }
    const kept = rows.get(rowKey(K))!.answer!
    expect(kept).not.toContain('pay1'); expect(unseal(K, kept)).toContain('pay1'); expect(unseal(K, kept)).not.toContain('setupToken')
  })
  it('two equal payments with two keys, or with no key, are two payments', async () => {
    await pay(req(K)); await pay(req(K2)); await pay(req(null)); await pay(req(null))
    expect(saved).toBe(4)
  })
  it('the same key with another body, address or person is refused and tells nothing', async () => {
    await pay(req(K))
    const other = [await pay(req(K, '{"amount":60}')), await pay(req(K, undefined, '/api/fees/i2/payments'))]
    h.user = { id: 'u2' }
    other.push(await pay(req(K)))
    for (const r of other) { expect(r.status).toBe(409); expect(await code(r)).toBe('REQUEST_KEY_MISMATCH') }
    expect(saved).toBe(1)
  })
  it('the saved answer is read only with the same key (a gift link, an event ticket)', () => {
    const s = seal(K, '{"link":"/e/gift/abc هدية"}')
    expect(s).not.toContain('gift'); expect(unseal(K, s)).toBe('{"link":"/e/gift/abc هدية"}')
    expect(() => unseal(K2, s)).toThrow(); expect(() => unseal(rowKey(K), s)).toThrow()
    expect(seal(K, 'x')).not.toBe(seal(K, 'x'))
  })
  it('a saved answer that cannot be opened: «look at the list first», the press ends, nothing is saved again', async () => {
    await pay(req(K)); rows.get(rowKey(K))!.answer = 'AAAA'
    const r = await pay(req(K))
    expect(r.status).toBe(409); expect(r.headers.get('x-request-ended')).toBe('1'); expect(await code(r)).toBe('REQUEST_NOT_FINISHED'); expect(saved).toBe(1)
  })
  it('rights are asked again before a saved answer is given; capital letters make another key', async () => {
    await pay(req(K)); expect(may).not.toHaveBeenCalled()
    h.may = false
    const r = await pay(req(K))
    expect(r.status).toBe(403); expect(r.headers.get(ENDED_HEADER)).toBeNull() // it IS saved: the press is not over
    expect(JSON.stringify(await r.json())).not.toContain('pay1')
    expect(may.mock.calls[0][0]).toMatchObject({ user: { id: 'u1' }, body: { amount: 50 }, answer: { data: { id: 'pay1' } } })
    expect(rowKey('A'.repeat(32))).not.toBe(rowKey(K)); expect(saved).toBe(1)
  })
  it('a refusal is not kept: the person can try again', async () => {
    let refuse = true
    const route = withOnce(async () => (refuse ? Response.json({ success: false, error: { code: 'OVERPAY' } }, { status: 400 }) : ok(1)))
    expect((await route(req(K))).status).toBe(400)
    expect(rows.size).toBe(0)
    expect((await route(req(K))).headers.get(ENDED_HEADER)).toBe('1')
    refuse = false
    expect((await route(req(K))).status).toBe(201)
  })
  it('an error in the middle (thrown or 500) or a first run that died: never a silent second save', async () => {
    let runs = 0
    const thrown = withOnce(async () => { runs++; throw new Error('cut') }), failed = withOnce(async () => { runs++; return Response.json({}, { status: 500 }) })
    await expect(thrown(req(K))).rejects.toThrow('cut')
    expect(await code(await thrown(req(K)))).toBe('REQUEST_NOT_FINISHED')
    await failed(req(K2))
    expect(await code(await failed(req(K2)))).toBe('REQUEST_NOT_FINISHED')
    expect(runs).toBe(2)
    rows.set(rowKey(K), { ...rows.get(rowKey(K))!, status: 'RUNNING', createdAt: new Date(Date.now() - ALIVE_MS - 1000) })
    expect(await code(await thrown(req(K)))).toBe('REQUEST_NOT_FINISHED')
    expect(runs).toBe(2)
  })
  it('still running after the wait: a clear 409, not a second save', async () => {
    vi.useFakeTimers()
    try {
      let runs = 0
      const slow = withOnce(async () => { runs++; await new Promise((r) => setTimeout(r, 20_000)); return ok(1) })
      const a = slow(req(K)); await vi.advanceTimersByTimeAsync(50)
      const b = slow(req(K)); await vi.advanceTimersByTimeAsync(7_000)
      expect(await code(await b)).toBe('REQUEST_RUNNING')
      await vi.advanceTimersByTimeAsync(20_000)
      expect((await a).status).toBe(201); expect(runs).toBe(1)
    } finally { vi.useRealTimers() }
  })
  it('a strange key is refused; signed out or before the table is there the route itself answers', async () => {
    expect((await pay(req('x'))).status).toBe(400)
    h.user = null; await pay(req(K)); expect(rows.size).toBe(0)
    h.user = { id: 'u1' }; h.noTable = true
    expect((await pay(req(K))).status).toBe(201)
  })
})

describe('withMark: one long job at a time', () => {
  beforeEach(() => { rows.clear(); h.noTable = false })
  const busy = () => { throw new Error('BUSY') }
  it('the second waits for the first, or is told it is busy; the mark goes away, also after an error or a dead run', async () => {
    let now = 0, most = 0
    const job = async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, 40)); now-- }
    await Promise.all([withMark('x', 'u1', job, busy), withMark('x', 'u1', job, busy)])
    expect(most).toBe(1)
    const long = withMark('x', 'u1', job, busy)
    await expect(withMark('x', 'u1', job, busy, 0)).rejects.toThrow('BUSY')
    await long
    await expect(withMark('x', 'u1', async () => { throw new Error('cut') }, busy)).rejects.toThrow('cut')
    expect(rows.size).toBe(0)
    rows.set(rowKey('mark:x'), { key: rowKey('mark:x'), userId: 'u1', route: '', bodyHash: 'dead', status: 'RUNNING', createdAt: new Date(Date.now() - ALIVE_MS - 1) })
    await withMark('x', 'u1', job, busy, 0)
  })
  it('a job longer than ALIVE_MS keeps its mark: no second one beside it', async () => {
    vi.useFakeTimers()
    try {
      let now = 0, most = 0
      const send = (ms: number) => async () => { most = Math.max(most, ++now); await new Promise((r) => setTimeout(r, ms)); now-- }
      const long = withMark('x', 'u1', send(ALIVE_MS * 3), busy); await vi.advanceTimersByTimeAsync(ALIVE_MS * 2)
      await expect(withMark('x', 'u1', send(10), busy, 0)).rejects.toThrow('BUSY')
      await vi.advanceTimersByTimeAsync(ALIVE_MS + 1000); await long
      expect(most).toBe(1); expect(rows.size).toBe(0); expect(vi.getTimerCount()).toBe(0)
    } finally { vi.useRealTimers() }
  })
})

describe('once rules', () => {
  it('keys are random and accepted; the server keeps an answer longer than a browser keeps its key', () => {
    expect(new Set(Array.from({ length: 50 }, newRequestKey)).size).toBe(50)
    expect(goodKey(newRequestKey())).toBe(true); expect(goodKey('../x')).toBe(false)
    expect(KEEP_DAYS * 86_400_000).toBeGreaterThan(KEY_LIFE_MS)
  })
  it('only a real refusal ends the press', () => {
    const end = (status: number, code: string, ended: boolean, unanswered: boolean) => pressEnded({ status, code, ended }, unanswered)
    expect(end(400, 'X', false, false) && end(401, 'UNAUTHORIZED', false, false) && end(400, 'X', true, true) && end(409, 'REQUEST_NOT_FINISHED', true, true)).toBe(true)
    // the first try got no answer: a door before the route (signed out, two-step sign-in, too many, maintenance) does not end it
    for (const s of [401, 403, 413, 429]) expect(end(s, 'X', false, true)).toBe(false)
    for (const [s, c] of [[0, 'NETWORK'], [408, 'X'], [500, 'X'], [504, 'X'], [409, 'REQUEST_RUNNING']] as const) expect(end(s, c, false, false)).toBe(false)
  })
  it('secrets go, «notPaid» stays (it has «otp» in it)', () => {
    expect(withoutSecrets({ notPaid: 1, otp: 2, smsOtp: 3, passwordHash: 4, list: [{ resetToken: 5, id: 6 }] })).toEqual({ notPaid: 1, list: [{ id: 6 }] })
  })
})
