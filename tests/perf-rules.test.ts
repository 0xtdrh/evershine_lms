import { describe, expect, it } from 'vitest'
import { cleanBatch, cleanPath, groupBatch, overall, slowest } from '@/lib/perf/rules'

describe('S334 speed numbers', () => {
  it('paths lose ids, queries and odd characters', () => {
    expect(cleanPath('/dashboard/students/cmabc123def456ghi789jk?tab=fees')).toBe('/dashboard/students/[id]')
    expect(cleanPath('/api/groups/123/students')).toBe('/api/groups/[id]/students')
    expect(cleanPath('/receipts/TN-RCPT-2026-00012')).toBe('/receipts/[id]')
    expect(cleanPath('/dashboard/substitute-reconciliation')).toBe('/dashboard/substitute-reconciliation')
    expect(cleanPath('http://evil/x')).toBeNull()
  })
  it('a batch keeps only sensible samples', () => {
    const b = cleanBatch([
      { kind: 'API', path: '/api/students?x=1', ms: 120 },
      { kind: 'API', path: '/dashboard/x', ms: 10 }, // a request must be /api
      { kind: 'PAGE', path: '/dashboard/groups', ms: 900 },
      { kind: 'PAGE', path: '/login', ms: 900 }, // screens = dashboard only
      { kind: 'API', path: '/api/perf', ms: 5 }, // never itself
      { kind: 'API', path: '/api/x', ms: -1 }, { kind: 'X', path: '/api/x', ms: 1 }, { kind: 'API', path: '/api/x', ms: 999999 },
    ])
    expect(b).toEqual([{ kind: 'API', path: '/api/students', ms: 120 }, { kind: 'PAGE', path: '/dashboard/groups', ms: 900 }])
    expect(cleanBatch('nope')).toEqual([])
  })
  it('grouping adds up and counts slow ones', () => {
    const g = groupBatch([{ kind: 'API', path: '/api/a', ms: 100 }, { kind: 'API', path: '/api/a', ms: 2000 }, { kind: 'PAGE', path: '/dashboard', ms: 4000 }])
    expect(g).toEqual([
      { kind: 'API', path: '/api/a', count: 2, totalMs: 2100, maxMs: 2000, slowCount: 1 },
      { kind: 'PAGE', path: '/dashboard', count: 1, totalMs: 4000, maxMs: 4000, slowCount: 1 },
    ])
  })
  it('slowest first, with the change against the period before', () => {
    const now = [
      { kind: 'API' as const, path: '/api/a', count: 4, totalMs: 4000, maxMs: 2000, slowCount: 1 },
      { kind: 'API' as const, path: '/api/b', count: 3, totalMs: 300, maxMs: 200, slowCount: 0 },
      { kind: 'API' as const, path: '/api/c', count: 1, totalMs: 9000, maxMs: 9000, slowCount: 1 }, // too few
    ]
    const before = [{ kind: 'API' as const, path: '/api/a', count: 5, totalMs: 2500, maxMs: 900, slowCount: 0 }]
    const s = slowest(now, before, 'API')
    expect(s.map((x) => x.path)).toEqual(['/api/a', '/api/b'])
    expect(s[0]).toMatchObject({ avgMs: 1000, prevAvgMs: 500, change: 100, slowPct: 25 })
    expect(overall(now, 'API')).toEqual({ count: 8, avgMs: 1663, slowPct: 25 })
  })
})
