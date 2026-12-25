import { describe, expect, it } from 'vitest'
import { mergeFamilies, type Reason } from '@/lib/family/board-rules'
import { familyHealth } from '@/lib/crm/bodies'

const kids = [
  { id: 'a', name: 'Adam', parents: [{ id: 'g1', name: 'Mona', phone: '1' }, { id: 'g2', name: 'Hany', phone: '2' }] },
  { id: 'b', name: 'Nour', parents: [{ id: 'g1', name: 'Mona', phone: '1' }] },
  { id: 'c', name: 'Ali', parents: [{ id: 'g3', name: 'Sara', phone: '3' }] },
  { id: 'd', name: 'Alone', parents: [] },
]
const r = (x: Partial<Reason> & { kind: Reason['kind'] }): Reason => ({ ref: x.studentId ?? x.guardianId ?? 'x', on: null, text: '', ...x })
describe('the family board (S2069)', () => {
  it('one row per family, both parents and both children together, the most urgent first', () => {
    const rows = mergeFamilies([
      r({ kind: 'QUIET', studentId: 'c' }),
      r({ kind: 'CALL', studentId: 'b', on: '2026-12-01' }),
      r({ kind: 'RISK', guardianId: 'g2' }),
    ], kids, '2026-12-26')
    expect(rows.map((x) => x.guardianId)).toEqual(['g1', 'g3'])
    expect(rows[0].children.map((x) => x.name)).toEqual(['Adam', 'Nour'])
    expect(rows[0].reasons.map((x) => x.kind)).toEqual(['CALL', 'RISK'])
  })
  it('the same reason twice counts once; a late promise weighs more; a child without a parent is left out', () => {
    const late = mergeFamilies([r({ kind: 'CALL', studentId: 'c', on: '2026-12-01' }), r({ kind: 'CALL', studentId: 'c', on: '2026-12-01' })], kids, '2026-12-26')
    const now = mergeFamilies([r({ kind: 'CALL', studentId: 'c', on: '2026-12-26' })], kids, '2026-12-26')
    expect(late[0].points).toBeGreaterThan(now[0].points); expect(late[0].reasons).toHaveLength(1)
    expect(mergeFamilies([r({ kind: 'QUIET', studentId: 'd' })], kids, '2026-12-26')).toEqual([])
  })
})
describe('family health hears the other screens (S2057)', () => {
  const ok = { attendancePct: 100, overdueDays: 0, openComplaints: 0, lowRatings: 0, renewalNo: false, daysSinceAttended: 1 } as Parameters<typeof familyHealth>[0]
  it('a badly solved complaint, an unhappy first session and a quiet child each take from it', () => {
    expect(familyHealth(ok).score).toBe(100)
    const h = familyHealth({ ...ok, badlyClosed: true, guaranteeNo: true, quiet: true })
    expect(h.score).toBe(50); expect(h.reasons).toHaveLength(3)
  })
})
