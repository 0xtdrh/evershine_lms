import { describe, expect, it } from 'vitest'
import { partsPlan, partsState } from '@/lib/events/parts'

describe('S1404: a camp paid in parts', () => {
  it('splits the price: the first now, the last days before, the middle between', () => {
    const p = partsPlan(1000, 3, '2027-01-01', '2027-01-31', 3)
    expect(p.map((x) => x.amount)).toEqual([333.33, 333.33, 333.34])
    expect(p.map((x) => x.due)).toEqual(['2027-01-01', '2027-01-15', '2027-01-28'])
    expect(partsPlan(900, 2, '2027-01-01', '2027-01-31', 3).map((x) => x.due)).toEqual(['2027-01-01', '2027-01-28'])
  })
  it('booked too late = one part', () => { expect(partsPlan(900, 3, '2027-01-29', '2027-01-31', 3)).toHaveLength(1) })
  it('knows what is late and what is paid', () => {
    const plan = partsPlan(900, 3, '2027-01-01', '2027-01-31', 3)
    const s = partsState(plan, 300, '2027-01-20')
    expect(s.rows.map((r) => r.paid)).toEqual([true, false, false])
    expect(s.late).toBe(true)
    expect(s.next?.n).toBe(2)
    expect(partsState(plan, 600, '2027-01-20').late).toBe(false)
  })
})
