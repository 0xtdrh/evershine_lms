import { AsyncLocalStorage } from 'node:async_hooks'
import { beforeAll, describe, expect, it } from 'vitest'
import { hasTxStore, inTx, runInTx, setTxStore, txGate, txScope, type TxScope } from '@/lib/db/tx-scope'
import { poolSize, withPoolLimits } from '@/lib/db-url'

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

describe('saves at the same moment never hold every connection (night 25/12: five payments froze the system)', () => {
  it('without the store (a script) nothing is held back', async () => {
    expect(hasTxStore()).toBe(false)
    const gate = txGate(1); let now = 0, most = 0
    await Promise.all([1, 2, 3].map(() => gate(1000, async () => { most = Math.max(most, ++now); await wait(5); now-- })))
    expect(most).toBe(3)
  })

  describe('with the store', () => {
    beforeAll(() => { const als = new AsyncLocalStorage<TxScope>(); setTxStore({ get: () => als.getStore(), run: (s, fn) => als.run(s, fn) }) })

    it('at most `size` at once, all of them finish, a failing one gives its place back', async () => {
      const gate = txGate(2); let now = 0, most = 0
      const r = await Promise.allSettled([1, 2, 3, 4, 5, 6].map((n) => gate(1000, async () => { most = Math.max(most, ++now); await wait(5); now--; if (n % 2) throw new Error('x'); return n })))
      expect(most).toBe(2)
      expect(r.map((x) => x.status)).toEqual(['rejected', 'fulfilled', 'rejected', 'fulfilled', 'rejected', 'fulfilled'])
      expect(await gate(10, async () => 'free again')).toBe('free again')
    })

    it('a save inside a save does not wait for its own outer one', async () => {
      const gate = txGate(1)
      const r = await gate(1000, () => runInTx('outer', () => gate(1000, () => runInTx('inner', async () => inTx()))))
      expect(r).toBe('inner')
    })

    it('a long wait goes on as before instead of failing here, and the count stays right', async () => {
      const gate = txGate(1); let done = 0
      const slow = gate(1000, async () => { await wait(60); done++ })
      await gate(10, async () => { done++ })
      expect(done).toBe(1)
      await slow
      let now = 0, most = 0
      await Promise.all([1, 2, 3].map(() => gate(1000, async () => { most = Math.max(most, ++now); await wait(5); now-- })))
      expect(most).toBe(1)
    })

    it('inTx() is the save only while it runs: work left behind does not use a closed one', async () => {
      let late: Promise<unknown> = Promise.resolve()
      await runInTx('t', async () => { expect(inTx()).toBe('t'); late = wait(10).then(() => inTx()) })
      expect(await late).toBeUndefined()
      expect(inTx()).toBeUndefined()
    })

    it('the connection of a named lock is not a save: old values are not read on it', async () => {
      await runInTx('lock', async () => {
        txScope()!.locks = new Set(['a'])
        expect(inTx()).toBeUndefined()
        await runInTx('save', async () => expect(inTx()).toBe('save'))
      })
    })
  })

  it('the size of the pool is read from the URL', () => {
    expect(poolSize(withPoolLimits('mysql://x/y', { VERCEL: '1' }))).toBe(3)
    expect(poolSize(withPoolLimits('mysql://x/y', {}))).toBe(5)
    expect(poolSize(withPoolLimits('mysql://x/y?connection_limit=10', {}))).toBe(10)
  })
})
