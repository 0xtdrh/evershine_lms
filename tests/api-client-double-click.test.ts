import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchApi, fetchDirect } from '@/lib/api-client'
import { ENDED_HEADER, MAYBE_SAVED, NOT_SENT, ONCE_HEADER, REPEATED_HEADER } from '@/lib/http/once-rules'
import { notify } from '@/lib/notify'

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

  it('night 25/12: signed out (or stopped at any door before the route) after a cut: the key stays, so signing in and pressing again saves once', async () => {
    const keys: string[] = []
    const say = (status: number, code: string, headers = {}) => () => new Response(JSON.stringify({ success: false, error: { code, message: code } }), { status, headers })
    let next: () => Response = () => { throw new TypeError('Failed to fetch') }
    vi.stubGlobal('fetch', vi.fn(async (_u: string, o: RequestInit) => { keys.push((o.headers as Record<string, string>)[ONCE_HEADER]); return next() }))
    const pay = () => fetchApi('/api/wallet/topups', { method: 'POST', body: '{"amount":51}' }).catch((e) => e.code)
    await pay()
    for (const door of [say(401, 'UNAUTHORIZED'), say(403, 'TWO_FACTOR_SETUP'), say(429, 'RATE_LIMITED'), say(503, 'MAINTENANCE')]) { next = door; await pay() }
    next = say(409, 'REQUEST_NOT_FINISHED', { [ENDED_HEADER]: '1' }); await pay() // the route itself: look at the list first
    expect(new Set(keys).size).toBe(1)
    await pay()
    expect(new Set(keys).size).toBe(2)
  })

  it('night 25/12: the answer of the first try says that nothing new was recorded; an ordinary save says nothing', async () => {
    const warn = vi.spyOn(notify, 'warning').mockReturnValue('x')
    let next: () => Response = () => { throw new TypeError('Failed to fetch') }
    vi.stubGlobal('fetch', vi.fn(async () => next()))
    const pay = () => fetchApi('/api/accountant/expenses', { method: 'POST', body: '{"amount":52}' }).catch((e) => e.code)
    await pay()
    next = () => { const r = ok(); r.headers.set(REPEATED_HEADER, '1'); return r }
    await pay(); expect(warn).toHaveBeenCalledTimes(1)
    next = ok; await pay(); expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('night 25/12: a cut or an unexpected error on a payment says «press again, not twice»; a known reason and other addresses keep their own words', async () => {
    let next: () => Response = () => { throw new TypeError('Failed to fetch') }
    vi.stubGlobal('fetch', vi.fn(async () => next()))
    const send = (to: string, amount: number) => fetchApi(to, { method: 'POST', body: JSON.stringify({ amount }) }).catch((e) => e.message)
    const say = (status: number, code: string) => () => new Response(JSON.stringify({ success: false, error: { code, message: 'own words' } }), { status })
    expect(await send('/api/fees/i7/pay', 1)).toBe(MAYBE_SAVED.en)
    next = say(500, 'INTERNAL_ERROR'); expect(await send('/api/fees/i7/pay', 1)).toBe(MAYBE_SAVED.en)
    next = say(409, 'MONTH_LOCKED'); expect(await send('/api/fees/i7/pay', 2)).toBe('own words')
    next = say(500, 'INTERNAL_ERROR'); expect(await send('/api/students', 1)).toBe('own words')
  })

  it('night 25/12: she corrects the amount after a cut: told once that the first one may be saved too', async () => {
    const warn = vi.spyOn(notify, 'warning').mockReturnValue('x')
    let next: () => Response = () => { throw new TypeError('Failed to fetch') }
    vi.stubGlobal('fetch', vi.fn(async () => next()))
    const pay = (amount: number, to = 'i8') => fetchApi(`/api/fees/${to}/pay`, { method: 'POST', body: JSON.stringify({ amount }) }).catch((e) => e.code)
    await pay(50); next = ok
    await pay(60, 'i9'); expect(warn).not.toHaveBeenCalled()
    await pay(60); await pay(70); expect(warn).toHaveBeenCalledTimes(1)
    warn.mockRestore()
  })

  it('S2657: offline before the press = «not sent» and nothing goes out; after a try without an answer the old sentence and the key stay', async () => {
    const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    const keys: string[] = []; let next: () => Response = ok
    const f = vi.fn(async (_u: string, o: RequestInit) => { keys.push((o.headers as Record<string, string>)[ONCE_HEADER]); return next() }); vi.stubGlobal('fetch', f)
    const pay = (id: string, amount = 5) => fetchApi(`/api/fees/${id}/payments`, { method: 'POST', body: JSON.stringify({ amount }) }).catch((e) => e.message)
    expect(await pay('n1')).toBe(NOT_SENT('/api/fees/n1/payments').en); expect(f).not.toHaveBeenCalled()
    net.mockReturnValue(true); expect(await pay('n1')).toEqual({ id: 'x' }) // the internet is back, she presses again
    // a request that went out and lost its answer
    next = () => { throw new TypeError('Failed to fetch') }
    expect(await pay('n2')).toBe(MAYBE_SAVED.en)
    net.mockReturnValue(false)
    expect(await pay('n2')).toBe(MAYBE_SAVED.en)
    expect(await pay('n2', 6)).toBe(MAYBE_SAVED.en) // another amount: the first one may still be saved, so no «not sent»
    net.mockReturnValue(true); next = ok; await pay('n2')
    expect(new Set([keys[1], keys[2], keys[4]]).size).toBe(1)
    net.mockRestore()
  })

  it('S2657: a receipt file: «not sent» only when offline; after a cut she looks before sending again', async () => {
    const f = vi.fn(async () => { throw new TypeError('Failed to fetch') }); vi.stubGlobal('fetch', f)
    const send = (what?: 'RECEIPT') => fetchDirect('/api/x', { method: 'POST' }, what).catch((e) => e.message)
    expect(await send('RECEIPT')).toContain('do not know if the receipt arrived')
    expect(await send()).toContain('No connection')
    const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    expect(await send('RECEIPT')).toContain('was not sent'); expect(f).toHaveBeenCalledTimes(2)
    net.mockRestore()
  })

  it('S2657: another amount still on its way when the phone goes offline → never «not sent»; a gateway 504 on a receipt → «we do not know»', async () => {
    const net = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    let cut: (e: Error) => void = () => {}
    vi.stubGlobal('fetch', vi.fn(() => new Promise((_ok, no) => { cut = no })))
    const pay = (amount: number) => fetchApi('/api/fees/n3/payments', { method: 'POST', body: JSON.stringify({ amount }) }).catch((e) => e.message)
    const first = pay(100), cutFirst = cut
    net.mockReturnValue(false)
    const second = pay(200); cut(new TypeError('Failed to fetch')); cutFirst(new TypeError('Failed to fetch'))
    expect(await second).toBe(MAYBE_SAVED.en); expect(await first).toBe(MAYBE_SAVED.en)
    net.mockReturnValue(true)
    const answer = (status: number, body: string) => { vi.stubGlobal('fetch', vi.fn(async () => new Response(body, { status }))); return fetchDirect('/api/x', { method: 'POST' }, 'RECEIPT').then((r) => r.status, (e) => e.message) }
    expect(await answer(504, '<html>Gateway</html>')).toContain('do not know if the receipt arrived')
    expect(await answer(500, '{"success":false,"error":{"message":"why"}}')).toBe(500)
    expect(await answer(413, 'too big')).toBe(413)
    net.mockRestore()
  })

  it('reads and edits carry no key', async () => {
    const f = vi.fn(async (_u: string, _o: RequestInit) => ok()); vi.stubGlobal('fetch', f)
    await fetchApi('/api/x'); await fetchApi('/api/x', { method: 'PATCH', body: '{}' })
    expect(f.mock.calls.every(([, o]) => !(o.headers as Record<string, string>)[ONCE_HEADER])).toBe(true)
  })
})
