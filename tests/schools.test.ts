import { describe, expect, it } from 'vitest'
import { cleanName, schoolKey, schoolShares } from '@/lib/schools/rules'

describe('9-ج schools', () => {
  it('the same school written in different ways has one key', () => {
    expect(schoolKey('مدرسة النيل الخاصة')).toBe(schoolKey('مدرسه النيل الخاصه'))
    expect(schoolKey('  مدرسة   النيل  الخاصة ')).toBe('النيل الخاصه')
    expect(schoolKey('Nile School')).toBe(schoolKey('the nile'))
    expect(schoolKey('الأمل')).toBe(schoolKey('الامل'))
    expect(schoolKey('مدرسة الأمل')).not.toBe(schoolKey('مدرسة النور'))
  })
  it('tidy names', () => {
    expect(cleanName('  مدرسة   النيل ')).toBe('مدرسة النيل')
  })
  it('shares: top schools, the rest, and students with no school', () => {
    const r = schoolShares([{ schoolId: 'a', count: 5 }, { schoolId: 'b', count: 3 }, { schoolId: 'c', count: 1 }, { schoolId: null, count: 1 }], 2)
    expect(r.total).toBe(10)
    expect(r.head.map((x) => [x.schoolId, x.pct])).toEqual([['a', 50], ['b', 30]])
    expect([r.rest, r.restPct, r.none, r.nonePct]).toEqual([1, 10, 1, 10])
  })
})
