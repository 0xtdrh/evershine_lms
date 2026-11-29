import { describe, expect, it } from 'vitest'
import { compactSlots, time12 } from '@/lib/groups/slot-text'

const AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت']
const name = (i: number) => AR[i]

describe('S66 short schedule text', () => {
  it('every day at one time', () => {
    expect(compactSlots([0, 1, 2, 3, 4, 5, 6].map((d) => ({ dayOfWeek: d, time: '16:00' })), name, true)).toBe('يوميًا 4:00 م')
  })
  it('two days, Saturday first', () => {
    expect(compactSlots([{ dayOfWeek: 1, time: '17:00' }, { dayOfWeek: 6, time: '17:00' }], name, true)).toBe('السبت والاتنين 5:00 م')
  })
  it('different times are listed by time', () => {
    expect(compactSlots([{ dayOfWeek: 2, time: '18:00' }, { dayOfWeek: 0, time: '16:00' }], name, true)).toBe('الأحد 4:00 م · التلات 6:00 م')
  })
  it('empty or broken input', () => {
    expect(compactSlots(null, name, true)).toBe('')
    expect(compactSlots([{ dayOfWeek: 1 } as never], name, true)).toBe('')
    expect(time12('09:30', false)).toBe('9:30 am')
    expect(time12('00:15', true)).toBe('12:15 ص')
  })
})
