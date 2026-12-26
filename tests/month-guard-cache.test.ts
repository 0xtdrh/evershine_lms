import { AsyncLocalStorage } from 'node:async_hooks'
import type { PrismaClient } from '@prisma/client'
import { describe, expect, it, vi } from 'vitest'
import { runInTx, setTxStore, type TxScope } from '@/lib/db/tx-scope'
import { closedMonthMessage, withMonthGuard } from '@/lib/month-close/guard'
import { addMonths, currentYm } from '@/lib/month-close/rules'

const als = new AsyncLocalStorage<TxScope>()
setTxStore({ get: () => als.getStore(), run: (s, fn) => als.run(s, fn) })

type Locks = { ym: string; scopeKey: string }[]
type Op = { model: string; operation: string; args: unknown; query: (a: unknown) => Promise<unknown> }
const LAST = addMonths(currentYm(), -1)
const CLOSED: Locks = [{ ym: LAST, scopeKey: 'ALL' }]
const expense = { id: 'e1', date: new Date(`${LAST}-10`), amount: 100, campusId: 'c1' }

/** the guard with `answer` = the closed months now, `rows` = what the changed table holds in past months */
function setup(answer: () => Promise<Locks>, rows: Record<string, unknown>[] = []) {
  let write: (o: Op) => Promise<unknown> = async () => null
  const c = {
    monthLock: { findMany: vi.fn(answer) },
    expense: { findMany: vi.fn(async () => rows) },
    enrollmentAttendanceRecord: { findMany: vi.fn(async () => rows) },
    $extends: (x: { query: { $allModels: { $allOperations: typeof write } } }) => { write = x.query.$allModels.$allOperations; return {} },
  }
  withMonthGuard(c as unknown as PrismaClient)
  const run = (operation: string, args: unknown, model = 'Expense') => write({ model, operation, args, query: async () => 'saved' })
  return { c, run, add: (data: unknown, operation = 'create') => run(operation, { data }) }
}

describe('closed months are never answered from memory (night 25/12, S2525)', () => {
  it('closed by another server a second ago: a new row, a change and a delete are all refused', async () => {
    let now: Locks = []
    const { run, add } = setup(async () => now, [expense])
    expect(await closedMonthMessage('Expense', expense)).toBeNull()
    expect(await run('update', { where: { id: 'e1' }, data: { amount: 90 } })).toBe('saved')
    now = CLOSED
    expect(await closedMonthMessage('Expense', expense)).toContain('closed')
    await expect(add(expense)).rejects.toThrow(/closed/)
    await expect(run('update', { where: { id: 'e1' }, data: { amount: 90 } })).rejects.toThrow(/closed/)
    await expect(run('delete', { where: { id: 'e1' } })).rejects.toThrow(/closed/)
    now = [] // reopened there: open here at once
    expect(await run('delete', { where: { id: 'e1' } })).toBe('saved')
  })

  it('no answer from the database: refused, never «nothing is closed»', async () => {
    const { run } = setup(async () => { throw Object.assign(new Error('no connection'), { code: 'P2024' }) }, [expense])
    await expect(closedMonthMessage('Expense', expense)).rejects.toThrow('no connection')
    await expect(run('delete', { where: { id: 'e1' } })).rejects.toThrow('no connection')
  })

  it('a row of this month moved into a closed month is refused', async () => {
    const { c, run } = setup(async () => CLOSED)
    c.expense.findMany.mockResolvedValueOnce([]).mockResolvedValueOnce([{ ...expense, date: new Date() }])
    await expect(run('update', { where: { id: 'e1' }, data: { date: expense.date } })).rejects.toThrow(/closed/)
  })

  it('a past row put in a closed branch without a new day is refused; a big update is checked to its last row', async () => {
    const { c, run } = setup(async () => [{ ym: LAST, scopeKey: 'c2' }], [expense])
    await expect(run('update', { where: { id: 'e1' }, data: { campusId: 'c2' } })).rejects.toThrow(/closed/)
    await expect(run('update', { where: { id: 'e1' }, data: { campus: { connect: { id: 'c2' } } } })).rejects.toThrow(/closed/)
    expect(await run('update', { where: { id: 'e1' }, data: { campusId: 'c3' } })).toBe('saved')
    c.expense.findMany.mockResolvedValueOnce(Array.from({ length: 500 }, (_, i) => ({ ...expense, id: `x${i}` }))).mockResolvedValueOnce([{ ...expense, id: 'last', campusId: 'c2' }])
    await expect(run('deleteMany', { where: {} })).rejects.toThrow(/closed/)
  })

  it('a row of today asks nothing; a list of a past month asks once', async () => {
    const { c, add } = setup(async () => [])
    expect(await add({ date: new Date(), campusId: 'c1' })).toBe('saved')
    expect(c.monthLock.findMany).not.toHaveBeenCalled()
    expect(await add([1, 2, 3].map((n) => ({ ...expense, campusId: `c${n}` })), 'createMany')).toBe('saved')
    expect(c.monthLock.findMany).toHaveBeenCalledTimes(1)
  })

  it('attendance of today is saved without one extra read', async () => {
    const { c, run } = setup(async () => CLOSED)
    const day = { studentEnrollmentId: 's1', attendanceDate: new Date() }
    expect(await run('upsert', { where: { studentEnrollmentId_attendanceDate: day }, create: { ...day, status: 'PRESENT' }, update: { status: 'PRESENT' } }, 'EnrollmentAttendanceRecord')).toBe('saved')
    expect(c.enrollmentAttendanceRecord.findMany).not.toHaveBeenCalled()
    expect(c.monthLock.findMany).not.toHaveBeenCalled()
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
