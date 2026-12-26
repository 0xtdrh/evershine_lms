import { describe, expect, it } from 'vitest'
import { linesToRows, parseHostList } from '@/lib/events/host-list'

describe('S1399: a school\'s children list', () => {
  it('reads names and birth dates, skips the header, empty lines, numbers and the same name twice', () => {
    const r = parseHostList([['الاسم', 'تاريخ الميلاد'], ['عمر أحمد', '01/05/2016'], [''], ['123'], ['عمر  أحمد'], ['Mariam Ali', '2015-02-03'], ['Ziad', 'غلط']])
    expect(r.children).toEqual([{ name: 'عمر أحمد', birthDate: '2016-05-01' }, { name: 'Mariam Ali', birthDate: '2015-02-03' }, { name: 'Ziad', birthDate: null }])
    expect(r.bad).toEqual([4])
  })
  it('splits pasted lines on commas (also the Arabic one) and tabs', () => {
    expect(linesToRows('عمر، 2016-05-01\nمريم\tx')).toEqual([['عمر', '2016-05-01'], ['مريم', 'x']])
  })
  it('keeps at most 500 children', () => {
    expect(parseHostList(Array.from({ length: 600 }, (_, i) => [`Child ${i} x`])).children).toHaveLength(500)
  })
})
