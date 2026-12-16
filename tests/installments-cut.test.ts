import { describe, expect, it } from 'vitest'
import { scheduleStatus } from '@/lib/installments/rules'

// test 16/12: an invoice cut after its schedule was made (a transfer) must not show the later parts as still due
const parts = [
  { n: 1, amount: 320, dueDate: '2026-12-16' },
  { n: 2, amount: 240, dueDate: '2026-12-30' },
  { n: 3, amount: 240, dueDate: '2027-01-30' },
]

describe('instalments when the invoice total was cut', () => {
  it('parts beyond the new total are CUT, never late, and nothing is next', () => {
    const st = scheduleStatus(parts, 320, '2027-02-10', 3, 320)
    expect(st.parts.map((p) => p.state)).toEqual(['PAID', 'CUT', 'CUT'])
    expect(st.next).toBeNull()
    expect(st.lateAmount).toBe(0)
  })
  it('a part half inside the new total shrinks to what is left', () => {
    const st = scheduleStatus(parts, 320, '2026-12-20', 3, 440)
    expect(st.parts.map((p) => [p.amount, p.state])).toEqual([[320, 'PAID'], [120, 'UPCOMING'], [240, 'CUT']])
    expect(st.next?.n).toBe(2)
  })
  it('without a total it works as before', () => {
    const st = scheduleStatus(parts, 320, '2026-12-20')
    expect(st.parts.map((p) => p.state)).toEqual(['PAID', 'UPCOMING', 'UPCOMING'])
  })
})
