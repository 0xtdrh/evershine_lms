import { describe, it, expect } from 'vitest'
import { hubLabel } from '@/lib/navigation/sections'

describe('S850 parent sections are not «management»', () => {
  it('parent sees ملفي / حسابي', () => {
    expect(hubLabel('home', true, 'PARENT')).toBe('ملفي')
    expect(hubLabel('admin', true, 'GUARDIAN')).toBe('حسابي')
    expect(hubLabel('admin', false, 'STUDENT')).toBe('My account')
  })
  it('staff keep the normal names', () => {
    expect(hubLabel('admin', true, 'ADMIN')).toBe('الإدارة')
    expect(hubLabel('home', true)).toBe('الرئيسية')
  })
})
