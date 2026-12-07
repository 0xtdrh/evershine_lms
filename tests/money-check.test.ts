import { beforeEach, describe, expect, it, vi } from 'vitest'

const run = vi.fn()
const alert = vi.fn()
vi.mock('@/lib/prisma', () => ({ prisma: {} }))
vi.mock('@/lib/health/money-rules', () => ({ runMoneyRules: (...a: unknown[]) => run(...a) }))
vi.mock('@/lib/security/alerts', () => ({ securityAlert: (...a: unknown[]) => alert(...a) }))

describe('S1 nightly money check', () => {
  beforeEach(() => { run.mockReset(); alert.mockReset() })

  it('stays quiet when every rule holds', async () => {
    run.mockResolvedValue([{ key: 'a', en: 'A', ar: 'أ', bad: 0, sample: [] }, { key: 'b', en: 'B', ar: 'ب', bad: 0, sample: [] }])
    const { nightlyMoneyCheck } = await import('@/lib/health/money-check')
    expect(await nightlyMoneyCheck()).toEqual({ rules: 2, broken: 0, failed: 0 })
    expect(alert).not.toHaveBeenCalled()
  })

  it('tells the Super Admins once, naming the broken rules', async () => {
    run.mockResolvedValue([{ key: 'a', en: 'Paid = payments', ar: 'المدفوع = الدفعات', bad: 3, sample: [] }, { key: 'b', en: 'B', ar: 'ب', bad: 0, sample: [] }])
    const { nightlyMoneyCheck } = await import('@/lib/health/money-check')
    expect(await nightlyMoneyCheck()).toEqual({ rules: 2, broken: 1, failed: 0 })
    expect(alert).toHaveBeenCalledTimes(1)
    expect(alert.mock.calls[0][0]).toBe('MONEY_RULES')
    expect(alert.mock.calls[0][1].textAr).toContain('المدفوع = الدفعات (3)')
  })
})
