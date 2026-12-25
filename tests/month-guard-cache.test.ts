import { AsyncLocalStorage } from 'node:async_hooks'
import type { PrismaClient } from '@prisma/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { runInTx, setTxStore, type TxScope } from '@/lib/db/tx-scope'
import { closedMonthMessage, forgetLocks, withMonthGuard } from '@/lib/month-close/guard'

const als = new AsyncLocalStorage<TxScope>()
setTxStore({ get: () => als.getStore(), run: (s, fn) => als.run(s, fn) })

/** a client whose closed months are what `answer` says */
const client = (answer: () => Promise<{ ym: string; scopeKey: string }[]>) => ({ monthLock: { findMany: vi.fn(answer) }, $extends: () => ({}) })
const CLOSED = [{ ym: '2026-11', scopeKey: 'ALL' }]
const expense = { date: new Date('2026-11-10'), campusId: 'c1' }

describe('closed months: an old answer never stays in the cache (night 25/12)', () => {
  let shared: ReturnType<typeof client>
  beforeEach(() => { forgetLocks(); shared = client(async () => CLOSED); withMonthGuard(shared as unknown as PrismaClient) })

  it('a save that began before the close uses its answer for itself only', async () => {
    const save = client(async () => []) // its view of the data is from before the close
    await runInTx(save, async () => expect(await closedMonthMessage('Expense', expense)).toBeNull())
    expect(shared.monthLock.findMany).not.toHaveBeenCalled()
    expect(await closedMonthMessage('Expense', expense)).toContain('November 2026')
  })

  it('an answer asked before the close and arriving after it is not kept', async () => {
    let arrive: (v: typeof CLOSED) => void = () => {}
    shared.monthLock.findMany.mockImplementationOnce(() => new Promise((r) => { arrive = r }))
    const early = closedMonthMessage('Expense', expense)
    forgetLocks() // the month is closed now
    arrive([])
    expect(await early).toBeNull()
    expect(await closedMonthMessage('Expense', expense)).toContain('November 2026')
  })

  it('a normal answer is kept, also for a save', async () => {
    await closedMonthMessage('Expense', expense)
    const save = client(async () => [])
    await runInTx(save, async () => expect(await closedMonthMessage('Expense', expense)).toContain('November 2026'))
    expect(save.monthLock.findMany).not.toHaveBeenCalled()
    expect(shared.monthLock.findMany).toHaveBeenCalledTimes(1)
  })

  it('no answer from the database and nothing known yet: refused, never «nothing is closed»', async () => {
    shared.monthLock.findMany.mockRejectedValueOnce(Object.assign(new Error('no connection'), { code: 'P2024' }))
    await expect(closedMonthMessage('Expense', expense)).rejects.toThrow('no connection')
  })
})

type Op = { model: string; operation: string; args: unknown; query: (a: unknown) => Promise<unknown> }
describe('a new row of a past month asks the database at that moment (night 25/12)', () => {
  const setup = (answer: () => Promise<{ ym: string; scopeKey: string }[]>) => {
    let write: (o: Op) => Promise<unknown> = async () => null
    const c = { monthLock: { findMany: vi.fn(answer) }, $extends: (x: { query: { $allModels: { $allOperations: typeof write } } }) => { write = x.query.$allModels.$allOperations; return {} } }
    forgetLocks()
    withMonthGuard(c as unknown as PrismaClient)
    return { c, add: (data: unknown, operation = 'create') => write({ model: 'Expense', operation, args: { data }, query: async () => 'saved' }) }
  }

  it('closed by another server a second ago: refused, although the cache still says open', async () => {
    let now: typeof CLOSED = []
    const { add } = setup(async () => now)
    await closedMonthMessage('Expense', expense) // the cache: nothing is closed
    now = CLOSED
    await expect(add(expense)).rejects.toThrow(/closed/)
  })

  it('a row of today asks nothing; a list of a past month asks once', async () => {
    const { c, add } = setup(async () => [])
    expect(await add({ date: new Date(), campusId: 'c1' })).toBe('saved')
    expect(c.monthLock.findMany).not.toHaveBeenCalled()
    expect(await add([1, 2, 3].map((n) => ({ ...expense, campusId: `c${n}` })), 'createMany')).toBe('saved')
    expect(c.monthLock.findMany).toHaveBeenCalledTimes(1)
  })

  it('inside a save the answer is read with a lock, on the save itself: a close waits for it', async () => {
    const { c, add } = setup(async () => [])
    const asked: string[] = []
    const save = { $queryRaw: async (sql: TemplateStringsArray) => { asked.push(sql.join('?')); return [] } }
    expect(await runInTx(save, () => add(expense))).toBe('saved')
    expect(asked).toHaveLength(1)
    expect(asked[0]).toMatch(/MonthLock.*FOR UPDATE/)
    expect(c.monthLock.findMany).not.toHaveBeenCalled()
  })
})
