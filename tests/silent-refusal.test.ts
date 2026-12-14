import { afterEach, describe, expect, it, vi } from 'vitest'

const error = vi.fn()
vi.mock('@/lib/notify', () => ({ notify: { error } }))
vi.mock('../lib/notify', () => ({ notify: { error } }))

describe('a refused save always says why (final test 14/12)', () => {
  afterEach(() => error.mockClear())
  const run = async (o: object) => {
    const { queryClient } = await import('@/lib/query-client')
    await queryClient.getMutationCache().build(queryClient, { mutationFn: () => Promise.reject(new Error('السبب')), ...o }).execute(undefined).catch(() => {})
  }
  it('a button without its own message shows the reason of the server', async () => { await run({}); expect(error).toHaveBeenCalledExactlyOnceWith('السبب') })
  it('a button that has its own message is not answered twice', async () => { await run({ onError: () => {} }); expect(error).not.toHaveBeenCalled() })
  it('work that runs by itself stays quiet', async () => { await run({ meta: { quiet: true } }); expect(error).not.toHaveBeenCalled() })
})

describe('a screen that did not load says so (final test 14/12)', () => {
  afterEach(() => error.mockClear())
  const load = async (status: number, o: object = {}) => {
    const { queryClient } = await import('@/lib/query-client')
    await queryClient.fetchQuery({ queryKey: ['t', status, JSON.stringify(o)], retry: false, queryFn: () => Promise.reject(Object.assign(new Error('x'), { status })), ...o }).catch(() => {})
  }
  it('a server fault shows one message with «try again»', async () => {
    await load(500)
    expect(error).toHaveBeenCalledExactlyOnceWith(expect.any(String), expect.objectContaining({ id: 'load-failed', action: expect.any(Object) }))
  })
  it('a refusal and a stopped database are answered elsewhere', async () => { await load(403); await load(404); await load(503); await load(500, { meta: { quiet: true } }); expect(error).not.toHaveBeenCalled() })
})
