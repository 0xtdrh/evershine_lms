import { describe, expect, it } from 'vitest'
import { fieldLabel, localizeFieldMessage, networkMessage, validationSummary } from '@/lib/i18n/api-messages'
import { candidateNames } from '@/lib/ui/field-errors'

// S327 (owner 5/12): form errors say which field and what to do
describe('S327 field errors', () => {
  it('names fields the way the screen does', () => {
    expect(fieldLabel('phoneNumber', 'ar')).toBe('التليفون')
    expect(fieldLabel('guardian.email', 'en')).toBe('E-mail')
    expect(fieldLabel('items.0.amount', 'ar')).toBe('المبلغ')
    expect(fieldLabel('schoolName', 'en')).toBe('school Name')
    expect(fieldLabel('branchId', 'en')).toBe('branch')
  })

  it('turns zod messages into what to do, in Arabic only', () => {
    expect(localizeFieldMessage('Required', 'ar')).toMatch(/مطلوبة/)
    expect(localizeFieldMessage('String must contain at least 3 character(s)', 'ar')).toBe('اكتب 3 حروف على الأقل')
    expect(localizeFieldMessage('Invalid email', 'ar')).toMatch(/name@mail.com/)
    expect(localizeFieldMessage('Number must be greater than or equal to 0', 'ar')).toBe('أقل رقم مسموح 0')
    expect(localizeFieldMessage('Required', 'en')).toBe('Required')
    expect(localizeFieldMessage('الاسم مطلوب', 'ar')).toBe('الاسم مطلوب')
  })

  it('sums up at most 4 fields, each once', () => {
    const f = (field: string) => ({ field, message: 'x' })
    expect(validationSummary([f('name'), f('name'), f('phone')], 'ar')).toBe('راجع الخانات اللي باللون الأحمر: الاسم (x)، التليفون (x)')
    expect(validationSummary(['name', 'phone', 'email', 'date', 'amount', 'notes'].map(f), 'en')).toMatch(/and 2 more$/)
    expect(validationSummary(['name', 'phone', 'email', 'date', 'amount'].map(f), 'ar')).toMatch(/و1 كمان$/)
  })

  it('network message keeps the person calm', () => {
    expect(networkMessage('ar')).toMatch(/اللي كتبته لسه موجود/)
    expect(networkMessage('en')).toMatch(/still here/)
  })

  it('finds inputs by full name, underscores or the last part', () => {
    expect(candidateNames('phone')).toEqual(['phone'])
    expect(candidateNames('guardian.phone')).toEqual(['guardian.phone', 'guardian_phone', 'phone'])
    expect(candidateNames('items.0.amount')).toEqual(['items.0.amount', 'items_0_amount', 'amount'])
  })
})
