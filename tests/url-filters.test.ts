import { describe, expect, it } from 'vitest'
import { activeCount, readFilters, writeFilters } from '@/hooks/use-url-filters'

const D = { q: '', status: 'ACTIVE', campus: '' }

describe('S110 filters in the link', () => {
  it('reads only the known filters; missing ones keep the default', () => {
    expect(readFilters('?status=COMPLETED&campus=c1&evil=1', D)).toEqual({ q: '', status: 'COMPLETED', campus: 'c1' })
    expect(readFilters('', D)).toEqual(D)
  })
  it('writes only what differs from the default and keeps other params (tab, group)', () => {
    expect(writeFilters('?tab=list&group=g1', { q: 'ali', status: 'ACTIVE', campus: '' }, D)).toBe('?tab=list&group=g1&q=ali')
    expect(writeFilters('?status=COMPLETED', D, D)).toBe('')
  })
  it('counts the filters that are on (search not counted)', () => {
    expect(activeCount({ q: 'x', status: 'COMPLETED', campus: 'c' }, D)).toBe(2)
    expect(activeCount(D, D)).toBe(0)
  })
})
