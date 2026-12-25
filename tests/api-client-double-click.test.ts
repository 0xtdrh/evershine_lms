import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi } from '@/lib/api-client'
import { ONCE_HEADER } from '@/lib/http/once-rules'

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

  it('a press whose answer never came keeps its key; any answer ends it; a new press has a new key', async () => {
    const keys: string[] = []
    const say = (status: number, code: string) => new Response(JSON.stringify({ success: false, error: { code, message: code } }), { status, headers: { 'content-type': 'application/json' } })
    let next: () => Response = () => { throw new TypeError('Failed to fetch') }
    vi.stubGlobal('fetch', vi.fn(async (_u: string, o: RequestInit) => { keys.push((o.headers as Record<string, string>)[ONCE_HEADER]); return next() }))
    const pay = () => fetchApi('/api/fees/i1/pay', { method: 'POST', body: '{"amount":50}' }).catch((e) => e.code)
    expect(await pay()).toBe('NETWORK')
    next = () => new Response('{"success":tr', { status: 201 }) // cut in the middle of the answer
    expect(await pay()).toBe('NETWORK')
    next = () => say(409, 'REQUEST_RUNNING'); await pay()
    next = ok; await pay() // the answer arrives
    await pay() // the same amount on purpose
    next = () => say(400, 'OVERPAY'); await pay(); await pay()
    expect(new Set(keys.slice(0, 4)).size).toBe(1)
    expect(new Set(keys.slice(3)).size).toBe(4)
    expect(keys.every((k) => /^[0-9a-f]{32}$/.test(k))).toBe(true)
  })

  it('reads and edits carry no key', async () => {
    const f = vi.fn(async (_u: string, _o: RequestInit) => ok()); vi.stubGlobal('fetch', f)
    await fetchApi('/api/x'); await fetchApi('/api/x', { method: 'PATCH', body: '{}' })
    expect(f.mock.calls.every(([, o]) => !(o.headers as Record<string, string>)[ONCE_HEADER])).toBe(true)
  })
})
