import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi } from '@/lib/api-client'
import { REPEAT_HEADER, repeatSince } from '@/lib/http/repeat'

const ok = () => new Response(JSON.stringify({ success: true, data: { id: 'x' } }), { status: 200, headers: { 'content-type': 'application/json' } })

describe('fetchApi double click (night hunt 7/12, S477)', () => {
  afterEach(() => vi.unstubAllGlobals())

  it('two identical changes at the same moment are sent once; both callers get the answer', async () => {
    const f = vi.fn(async () => ok()); vi.stubGlobal('fetch', f)
    const body = JSON.stringify({ amount: 100 })
    const [a, b] = await Promise.all([fetchApi('/api/x', { method: 'POST', body }), fetchApi('/api/x', { method: 'POST', body })])
    expect(f).toHaveBeenCalledTimes(1)
    expect(a).toEqual({ id: 'x' }); expect(b).toEqual({ id: 'x' })
  })

  it('different bodies, reads, and a change sent again after the answer all go out', async () => {
    const f = vi.fn(async () => ok()); vi.stubGlobal('fetch', f)
    await Promise.all([fetchApi('/api/x', { method: 'POST', body: '{"a":1}' }), fetchApi('/api/x', { method: 'POST', body: '{"a":2}' })])
    await Promise.all([fetchApi('/api/x'), fetchApi('/api/x')])
    await fetchApi('/api/x', { method: 'POST', body: '{"a":1}' })
    expect(f).toHaveBeenCalledTimes(5)
  })

  it('a change sent again after the internet was cut says so (once), an answered one never does', async () => {
    const sent: (string | null)[] = []
    let cut = true
    vi.stubGlobal('fetch', vi.fn(async (_u: string, o: RequestInit) => { sent.push((o.headers as Record<string, string>)[REPEAT_HEADER] ?? null); if (cut) throw new TypeError('Failed to fetch'); return ok() }))
    const pay = () => fetchApi('/api/fees/i1/pay', { method: 'POST', body: '{"amount":50}' })
    await expect(pay()).rejects.toMatchObject({ code: 'NETWORK' })
    cut = false
    await pay(); await pay()
    expect(sent[0]).toBeNull(); expect(sent[1]).toMatch(/^\d+$/); expect(sent[2]).toBeNull()
  })

  it('the server reads how long ago the first try left, never a strange value', () => {
    const now = new Date('2026-12-25T10:00:00Z')
    expect(repeatSince('60000', now)?.toISOString()).toBe('2026-12-25T09:58:50.000Z')
    expect([null, '', '-5', 'abc', '99999999'].map((h) => repeatSince(h, now))).toEqual([null, null, null, null, null])
  })
})
