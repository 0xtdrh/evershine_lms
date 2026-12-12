import { describe, expect, it } from 'vitest'
import { CATEGORY_AR, RESOURCE_META } from '@/lib/admin/permission-labels'

// Final test 12/12: the «Reports» group showed in English on the easy-permissions page.
describe('permission groups', () => {
  it('every group of the permissions pages has an Arabic name', () => {
    const missing = [...new Set(Object.values(RESOURCE_META).map((m) => m.category))].filter((c) => !CATEGORY_AR[c])
    expect(missing).toEqual([])
  })
})
