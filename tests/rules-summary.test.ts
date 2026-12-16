import { describe, expect, it } from 'vitest'
import { rulesSummary } from '@/lib/settings/rules-summary'

describe('S1014 rules in one line', () => {
  it('no rules = the defaults, said plainly', () => {
    const l = rulesSummary({ groups: [], refunds: [], excuses: [], booking: [] }, 48)
    expect(l.map((x) => x.kind)).toEqual(['groups', 'refunds', 'excuses', 'booking'])
    expect(l.every((x) => !x.set && x.extra === 0)).toBe(true)
    expect(l[0].ar).toBe('الدخول على طول · مفيش حد أدنى')
    expect(l[1].ar).toBe('مسموح · من غير رسوم')
    expect(l[2].ar).toBe('بيتقبل تلقائي · لحد يومين بعد الحصة')
    expect(l[3].ar).toBe('بيتحجز على طول · المكان محجوز 48 ساعة')
  })
  it('company rules win the line; narrower rules are counted', () => {
    const l = rulesSummary({
      groups: [{ scopeType: 'COMPANY', scopeId: null, entry: 'AFTER_PAYMENT', minStudents: 4 }, { scopeType: 'GROUP', scopeId: 'g1', entry: null, minStudents: 2 }],
      refunds: [{ scopeType: 'ALL', allowed: true, adminFeeType: 'PERCENT', adminFeeValue: 10 }],
      excuses: [{ scopeType: 'ALL', autoApprove: false, daysAfter: 5 }, { scopeType: 'GROUP', autoApprove: true, daysAfter: 1 }, { scopeType: 'TRACK', autoApprove: true, daysAfter: 1 }],
      booking: [{ scopeType: 'COMPANY', confirm: 'STAFF', holdHours: 24 }],
    }, 48)
    expect(l[0]).toMatchObject({ set: true, extra: 1, ar: 'الدخول بعد الدفع · أقل عدد للبداية 4' })
    expect(l[1].ar).toBe('مسموح · رسوم إدارية 10%')
    expect(l[2]).toMatchObject({ extra: 2, ar: 'الموظف بيوافق الأول · لحد 5 أيام بعد الحصة' })
    expect(l[3].ar).toBe('الموظف بيأكد الأول · المكان محجوز 24 ساعة')
  })
  it('refunds switched off for the company', () => {
    expect(rulesSummary({ groups: [], refunds: [{ scopeType: 'ALL', allowed: false, adminFeeType: 'FIXED', adminFeeValue: 0 }], excuses: [], booking: [] })[1].ar).toBe('مش مسموح')
  })
})
