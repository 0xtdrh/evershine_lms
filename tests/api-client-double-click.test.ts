import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi } from '@/lib/api-client'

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
})
