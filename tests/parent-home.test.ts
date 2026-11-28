import { describe, expect, it } from 'vitest'
import { attendancePercent, invoiceNeed, orderNeeds, type Need } from '@/lib/portal/parent-home-calc'

describe('parent home (phase 2, 28/11)', () => {
  const today = '2026-11-28'
  it('shows an unpaid invoice only when late or due within 7 days', () => {
    const inv = (due: string, total = 1200, paid = 0) => invoiceNeed({ id: 'i', studentId: 's', total, paid, dueDate: new Date(`${due}T10:00:00Z`) }, today, 'يوسف')
    expect(inv('2026-12-10')).toBeNull()
    expect(inv('2026-12-05')).toMatchObject({ kind: 'INVOICE', daysLeft: 7, late: false, amount: 1200 })
    expect(inv('2026-11-28')).toMatchObject({ daysLeft: 0, late: false })
    expect(inv('2026-11-25', 1200, 400)).toMatchObject({ daysLeft: -3, late: true, amount: 800 })
    expect(inv('2026-11-25', 1200, 1200)).toBeNull()
  })

  it('late money first, then renewals, announcements, surveys, ratings', () => {
    const n: Need[] = [
      { kind: 'RATING', id: 'r', studentId: 's', child: 'a', count: 2 },
      { kind: 'INVOICE', id: 'i1', studentId: 's', child: 'a', amount: 1, dueDate: today, late: false, daysLeft: 3 },
      { kind: 'RENEWAL', id: 'n', studentId: 's', child: 'a', early: true },
      { kind: 'INVOICE', id: 'i2', studentId: 's', child: 'a', amount: 1, dueDate: today, late: true, daysLeft: -2 },
      { kind: 'INVOICE', id: 'i3', studentId: 's', child: 'a', amount: 1, dueDate: today, late: false, daysLeft: 1 },
    ]
    expect(orderNeeds(n).map((x) => x.id)).toEqual(['i2', 'i3', 'i1', 'n', 'r'])
  })

  it('attendance %: present + late count, excused counts as absent', () => {
    expect(attendancePercent([{ status: 'PRESENT', count: 8 }, { status: 'LATE', count: 1 }, { status: 'EXCUSED', count: 1 }])).toBe(90)
    expect(attendancePercent([])).toBeNull()
  })
})

describe('S59 parent joins the online class only for young children', async () => {
  const { parentMayJoin } = await import('@/lib/online/rules')
  it('young or no own account → the parent may; older with an account → the child joins', () => {
    expect(parentMayJoin({ age: 6, hasAccount: true }, 8)).toBe(true)
    expect(parentMayJoin({ age: 8, hasAccount: true }, 8)).toBe(true)
    expect(parentMayJoin({ age: 9, hasAccount: true }, 8)).toBe(false)
    expect(parentMayJoin({ age: 14, hasAccount: false }, 8)).toBe(true)
    expect(parentMayJoin({ age: null, hasAccount: true }, 8)).toBe(true)
  })
})
