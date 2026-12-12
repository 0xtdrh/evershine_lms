import { describe, it, expect } from 'vitest'
import { joinDate } from '@/components/ui/birth-date-select'
import { navLabel, setNavRole } from '@/lib/i18n/nav'

describe('S878 birth date lists', () => {
  it('joins a real day', () => expect(joinDate(1, 6, 2017)).toBe('2017-06-01'))
  it('refuses a day that does not exist', () => expect(joinDate(31, 2, 2017)).toBeNull())
  it('needs all three parts', () => expect(joinDate(0, 6, 2017)).toBeNull())
})

describe('S863 role-aware menu names', () => {
  it('a branch manager sees «Branch board»', () => {
    setNavRole('BRANCH_MANAGER')
    expect(navLabel('Owner Board', 'ar')).toBe('لوحة الفرع')
    expect(navLabel('Owner Board', 'en')).toBe('Branch Board')
  })
  it('the owner keeps «Owner board»', () => {
    setNavRole('SUPER_ADMIN')
    expect(navLabel('Owner Board', 'en')).toBe('Owner Board')
    setNavRole('')
  })
})

import { bi } from '@/lib/i18n/bilingual'
describe('S16: bi() label maps can be listed', () => {
  it('Object.keys / entries / in work (the contact-log reason list was empty)', () => {
    const m = bi({ PAYMENT: ['Payment', 'الدفع'], OTHER: ['Other', 'حاجة تانية'] })
    expect(Object.keys(m)).toEqual(['PAYMENT', 'OTHER'])
    expect(Object.entries(m).length).toBe(2)
    expect('PAYMENT' in m).toBe(true)
    expect(typeof m.PAYMENT).toBe('string')
    expect(m.NOPE).toBeUndefined()
  })
})
