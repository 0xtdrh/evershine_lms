import { describe, expect, it } from 'vitest'
import { attendancePercent, childTab, foldInvoices, helpTip, invoiceNeed, kidStatus, orderKids, orderNeeds, type Need } from '@/lib/portal/parent-home-calc'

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

  const today = '2026-11-28'
  it('S601: late money, money, continuing?, ratings, surveys, then announcements', () => {
    const n: Need[] = [
      { kind: 'ANNOUNCEMENT', id: 'a', studentId: null, child: '', title: 't', titleAr: null },
      { kind: 'SURVEY', id: 's', studentId: 's', child: 'a', count: 1 },
      { kind: 'RATING', id: 'r', studentId: 's', child: 'a', count: 1 },
      { kind: 'RENEWAL', id: 'n', studentId: 's', child: 'a', early: false },
    ]
    expect(orderNeeds(n).map((x) => x.id)).toEqual(['n', 'r', 's', 'a'])
  })

  it('S585: two invoices or more become one «pay all» row in the place of the first one', () => {
    const i = (id: string, child: string, amount: number, daysLeft: number): Need => ({ kind: 'INVOICE', id, studentId: id, child, amount, dueDate: today, late: daysLeft < 0, daysLeft })
    const one = [i('a', 'يوسف', 850, 2), { kind: 'RENEWAL', id: 'n', studentId: 's', child: 'a', early: false } as Need]
    expect(foldInvoices(one)).toEqual(one)
    const out = foldInvoices(orderNeeds([{ kind: 'RENEWAL', id: 'n', studentId: 's', child: 'm', early: false }, i('a', 'يوسف', 850.5, 2), i('b', 'مريم', 850, -1), i('c', 'يوسف', 100, 5)]))
    expect(out.map((x) => x.kind)).toEqual(['PAY_ALL', 'RENEWAL'])
    expect(out[0]).toMatchObject({ amount: 1800.5, late: true, daysLeft: -1, parts: [{ child: 'مريم', amount: 850 }, { child: 'يوسف', amount: 950.5 }] })
  })

  it('S588: a child with something waiting or a session today first, then the soonest session, none last', () => {
    const k = (id: string, needs: number, date: string | null) => ({ id, needs, next: date ? { date, time: '17:00' } : null })
    const out = orderKids([k('none', 0, null), k('later', 0, '2026-12-03'), k('soon', 0, '2026-11-30'), k('today', 0, today), k('owes', 2, '2026-12-05')], today)
    expect(out.map((x) => x.id)).toEqual(['today', 'owes', 'soon', 'later', 'none'])
  })
})

describe('«أولادي» piece 2 (9/12)', () => {
  const base = { course: 'Robotics', waiting: null, pause: null, due: 0, dueLate: false, absentMonth: 0, homeworkOpen: 0, attendancePct: 90 }
  it('S605: one plain sentence, the most important first', () => {
    expect(kidStatus(base)).toMatchObject({ tone: 'good', ar: 'كله تمام' })
    expect(kidStatus({ ...base, homeworkOpen: 2 }).ar).toBe('عليه واجبين')
    expect(kidStatus({ ...base, homeworkOpen: 2, absentMonth: 2 }).ar).toBe('غاب مرتين الشهر ده')
    expect(kidStatus({ ...base, absentMonth: 3, due: 850, dueLate: true })).toMatchObject({ tone: 'bad', ar: 'عليه 850 ج متأخرة' })
    expect(kidStatus({ ...base, due: 850, dueLate: false }).tone).toBe('good') // money not late yet → the money line says it
    expect(kidStatus({ ...base, due: 850, dueLate: true, pause: { state: 'FROZEN', started: true } }).ar).toBe('متجمّد دلوقتي')
    expect(kidStatus({ ...base, pause: { state: 'FROZEN', started: false } }).tone).toBe('good') // asked, not started yet
    expect(kidStatus({ ...base, course: null }).ar).toBe('مش في جروب دلوقتي')
    expect(kidStatus({ ...base, course: null, waiting: { state: 'WAITING' } }).ar).toBe('مستني الجروب يبدأ')
  })
  it('S609: a tip about the child only, none when all is fine', () => {
    expect(helpTip({ attendancePct: 90, homeworkOpen: 0, absentMonth: 0 })).toBeNull()
    expect(helpTip({ attendancePct: 60, homeworkOpen: 1, absentMonth: 0 })?.ar).toBe('يساعده: يحضر كل الحصص')
    expect(helpTip({ attendancePct: 90, homeworkOpen: 1, absentMonth: 0 })?.ar).toBe('يساعده: يحل الواجب قبل الحصة')
  })
  it('S619: old tab names open the right new tab', () => {
    expect(childTab(null)).toBe('sessions')
    for (const t of ['overview', 'attendance', 'fees', 'excuses', 'one-to-one', 'recorded']) expect(childTab(t)).toBe('sessions')
    for (const t of ['results', 'reports', 'level']) expect(childTab(t)).toBe('level')
    expect(childTab('profile')).toBe('profile')
  })
})
