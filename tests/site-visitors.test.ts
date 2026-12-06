import { describe, expect, it } from 'vitest'
import { DEFAULT_SECTIONS, forVisitors, fromPrice } from '@/lib/site/courses'

describe('registration د4: the public website shows no price, no group times, no instructor (owner 6/12)', () => {
  const course = {
    slug: 'robots', price: { online: 850, onlinePer: 'MONTH' as const, recorded: 400, recordedDays: 90 },
    onlineGroups: [{ id: 'g1', name: 'G1', slots: [{ dayOfWeek: 1, time: '17:00' }], free: 2, startDate: null }],
    on: { ...DEFAULT_SECTIONS, instructor: true }, sections: { instructor: { show: true, name: { en: 'Ali', ar: 'علي' }, bio: { en: '', ar: '' }, photoUrl: 'https://x/y.jpg' }, faq: { show: true } },
  }
  it('strips prices, groups and the instructor; keeps the rest', () => {
    const v = forVisitors(course as never) as typeof course
    expect(v.price.online).toBeNull()
    expect(v.price.recorded).toBeNull()
    expect(v.onlineGroups).toEqual([])
    expect(v.on.price).toBe(false)
    expect(v.on.instructor).toBe(false)
    expect('instructor' in v.sections).toBe(false)
    expect(v.on.faq).toBe(true)
    expect(fromPrice(v.price, v.on.price)).toBeNull()
    expect(JSON.stringify(v)).not.toContain('Ali')
  })
  it('does not change the original (the family account still sees the price)', () => {
    forVisitors(course as never)
    expect(course.price.online).toBe(850)
  })
})
