import { describe, expect, it } from 'vitest'
import { amountsOf, FIRST_AMOUNTS, modeOf, modeSchema, tableFor } from '@/lib/approvals/mode'
import { limitFor } from '@/lib/approvals/rules'
import { DECISIONS, gatherDecisions, TASKS } from '@/lib/today/catalog'

const A = { DISCOUNT: 10, REFUND: 500, EXPENSE: 3000, VOID: 500, TRANSFER: 10000, BOX: 100, PAYROLL: 0 }
describe('S2799: who approves the money', () => {
  it('nothing chosen, or a half-written table, is no choice', () => {
    expect(modeOf({})).toBeNull()
    expect(modeOf({ BRANCH_MANAGER: { REFUND: 500 } })).toBeNull()
    expect(amountsOf({})).toEqual(FIRST_AMOUNTS)
  })
  it('«me»: nobody else may approve one pound, a job title with its own number included', () => {
    const t = tableFor({ 'T:title-1': { REFUND: 5000, EXPENSE: null }, SECRETARY: { VOID: 100 } }, 'OWNER', A)
    expect(modeOf(t)).toBe('OWNER')
    expect(limitFor(t, { role: 'BRANCH_MANAGER', titleId: 'title-1' }, 'REFUND')).toBe(0)
    expect(limitFor(t, { role: 'BRANCH_MANAGER', titleId: 'title-1' }, 'EXPENSE')).toBe(0)
    expect(limitFor(t, { role: 'SECRETARY' }, 'VOID')).toBe(0)
    expect(limitFor(t, { role: 'SUPER_ADMIN' }, 'REFUND')).toBeNull()
  })
  it('«the branch manager»: his numbers, and a job title keeps its own', () => {
    const t = tableFor({ 'T:title-1': { REFUND: 900 } }, 'BRANCH', A)
    expect([modeOf(t), amountsOf(t)]).toEqual(['BRANCH', A])
    expect(limitFor(t, { role: 'BRANCH_MANAGER' }, 'EXPENSE')).toBe(3000)
    expect(limitFor(t, { role: 'BRANCH_MANAGER', titleId: 'title-1' }, 'REFUND')).toBe(900)
  })
  it('a discount above 100% or an unknown word is refused', () => {
    const v = { mode: 'BRANCH', amounts: A, expenses: true, expenseFrom: 1000, weeklyFrom: 3000 }
    expect(modeSchema.safeParse(v).success).toBe(true)
    expect(modeSchema.safeParse({ ...v, amounts: { ...A, DISCOUNT: 120 } }).success).toBe(false)
    expect(modeSchema.safeParse({ ...v, mode: 'ALL' }).success).toBe(false)
  })
})

describe('S2799: one line for every decision', () => {
  const t = (key: string, count: number, urgent = false) => ({ key, en: key, ar: key, href: `/${key}`, urgent, count })
  it('the managers see one line with the sum; one kind alone keeps its page; the desk keeps its lines', () => {
    const list = [t('refunds', 2, true), t('overdueInvoices', 9), t('certificatesToApprove', 3)]
    const g = gatherDecisions(list, 'BRANCH_MANAGER')
    expect(g.map((x) => [x.key, x.count, x.urgent])).toEqual([['approvals', 5, true], ['overdueInvoices', 9, false]])
    expect(gatherDecisions(list.slice(0, 2), 'ADMIN')).toEqual(list.slice(0, 2))
    expect(gatherDecisions(list, 'SECRETARY')).toEqual(list)
  })
  it('every decision is a real task, and what is answered there opens there', () => {
    for (const [key, d] of Object.entries(DECISIONS)) { const task = TASKS.find((x) => x.key === key); expect(task, key).toBeTruthy(); expect(task!.href === '/dashboard/approvals', key).toBe(!!d!.here) }
  })
})
