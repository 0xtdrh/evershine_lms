import { describe, expect, it } from 'vitest'
import { cleanViews, viewsOf } from '@/lib/ui/saved-views'
import { isBackToList, rememberedList } from '@/lib/ui/list-memory'

describe('S354 saved views', () => {
  it('keeps only well-formed views, no duplicates', () => {
    const v = cleanViews([
      { id: 'abcd1234', name: ' متأخرين الكوثر ', path: '/dashboard/fees', query: 'status=OVERDUE' },
      { id: 'abcd1234', name: 'dup id', path: '/dashboard/fees', query: '?x=1' },
      { id: 'zzzz9999', name: 'same link', path: '/dashboard/fees', query: '?status=OVERDUE' },
      { id: 'bad', name: 'short id', path: '/dashboard/fees', query: '' },
      { id: 'qqqq1111', name: 'outside', path: '/receipts/x', query: '' },
      { id: 'wwww2222', name: 'script', path: '/dashboard/students', query: '?q=<script>' },
      { id: 'eeee3333', name: '', path: '/dashboard/students', query: '' },
      'junk',
    ])
    expect(v).toEqual([{ id: 'abcd1234', name: 'متأخرين الكوثر', path: '/dashboard/fees', query: '?status=OVERDUE' }])
    expect(cleanViews(null)).toEqual([])
    expect(viewsOf(v, '/dashboard/students')).toEqual([])
  })
  it('keeps at most 40', () => {
    const many = Array.from({ length: 60 }, (_, i) => ({ id: `id${String(i).padStart(4, '0')}`, name: `v${i}`, path: '/dashboard/students', query: `?q=${i}` }))
    expect(cleanViews(many)).toHaveLength(40)
  })
})

describe('S362 back to the same list', () => {
  it('a link to the list from a page inside it is «back»', () => {
    expect(isBackToList('/dashboard/students', '/dashboard/students/abc')).toBe(true)
    expect(isBackToList('/dashboard/students', '/dashboard/students')).toBe(false)
    expect(isBackToList('/dashboard/students?q=1', '/dashboard/students/abc')).toBe(false)
    expect(isBackToList('/dashboard/fees', '/dashboard/students/abc')).toBe(false)
    expect(isBackToList('https://x.com/dashboard/students', '/dashboard/students/a')).toBe(false)
  })
  it('opens the remembered address only when it is the same list with filters', () => {
    const m = { '/dashboard/students': '/dashboard/students?fee=OVERDUE', '/dashboard/fees': '/dashboard/fees', '/dashboard/work': '/dashboard/workers' }
    expect(rememberedList('/dashboard/students', m)).toBe('/dashboard/students?fee=OVERDUE')
    expect(rememberedList('/dashboard/fees', m)).toBe('/dashboard/fees')
    expect(rememberedList('/dashboard/groups', m)).toBeNull()
    expect(rememberedList('/dashboard/work', m)).toBeNull()
  })
})
