import { describe, expect, it } from 'vitest'
import { localizeMessage } from '@/lib/i18n/api-messages'
import { batchSchema } from '@/lib/site/codes'
import { createExpenseSchema } from '@/lib/validation/expense'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'

describe('final test wave 2 (12/12): money screens', () => {
  it('the branch refusal of budgets / treasury has Arabic (S30)', () => {
    expect(localizeMessage('This branch is not yours', 'ar')).toBe('الفرع ده مش ضمن فروعك.')
  })
  it('an impossible expense date says so in Arabic too (NB05)', () => {
    const r = createExpenseSchema.safeParse({ title: 'Test date', amount: 10, date: '2026-02-31' })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error?.issues)).toContain('التاريخ ده مش موجود')
  })
  it('a code batch whose end date already passed is refused (NG21)', () => {
    const r = batchSchema.safeParse({ batch: 'OLDCODE', count: 1, kind: 'PERCENT', value: 10, expiresAt: '2020-01-01' })
    expect(r.success).toBe(false)
    expect(JSON.stringify(r.error?.issues)).toContain('تاريخ النهاية عدّى')
    expect(batchSchema.safeParse({ batch: 'NEWCODE', count: 1, kind: 'PERCENT', value: 10, expiresAt: '2099-01-01' }).success).toBe(true)
  })
  it('counts on the profitability page are proper Arabic (S401)', () => {
    expect(arCount(3, AR_NOUN.session)).toBe('3 حصص')
    expect(arCount(2, AR_NOUN.student)).toBe('2 طالبين')
  })
})
