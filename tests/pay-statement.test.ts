import { describe, expect, it } from 'vitest'
import { dividedAmount, formerDays, hideStudentMoney, monthBounds, payKind, preDiscountValue, slipLinesFromStatement, statementGroup, statementTotals, type StatementGroupFacts } from '@/lib/teachers/pay-statement-calc'
import { shareOf } from '@/lib/teachers/group-share'

const base = (over: Partial<StatementGroupFacts> = {}): StatementGroupFacts => ({
  id: 'g1', label: 'Robots 1 A', place: 'Branch', rule: { fixed: null, percent: null, perSession: 100 }, fixedCounts: false,
  sessions: [], students: [], adjustments: [], ...over,
})

describe('instructor pay statement (2026-10-26)', () => {
  it('per session: only the sessions he taught and TechNova paid count', () => {
    const g = statementGroup(base({ sessions: [
      { date: '2026-10-20', n: 1, of: 4, counted: true },
      { date: '2026-10-25', n: 2, of: 4, counted: false, otherTeacher: 'Coach 2' },
      { date: '2026-10-27', n: 3, of: 4, counted: false, notPaidByTechNova: true },
    ] }))
    expect(g.sessionsCounted).toBe(1)
    expect(g.sessionAmount).toBe(100)
    expect(g.payKind).toBe('PER_SESSION')
  })

  it('percent: the instructor share per student only, refunds lower it, never negative', () => {
    const g = statementGroup(base({ rule: { fixed: null, percent: 20, perSession: null }, students: [
      { student: 'Youssef', preDiscountPaid: 600 }, { student: 'Omar', preDiscountPaid: -50 }, { student: 'Mariam', preDiscountPaid: 0 },
    ] }))
    expect(g.studentShares).toEqual([{ student: 'Youssef', share: 120 }])
    expect(g.percentAmount).toBe(120)
  })

  it('fixed counts once (the month the group started); mixed pay', () => {
    const g = statementGroup(base({ rule: { fixed: 500, percent: null, perSession: 100 }, fixedCounts: true, sessions: [{ date: '2026-10-20', n: 1, of: 4, counted: true }] }))
    expect(g.fixedAmount).toBe(500)
    expect(g.total).toBe(600)
    expect(g.payKind).toBe('MIXED')
    expect(statementGroup(base({ rule: { fixed: 500, percent: null, perSession: null }, fixedCounts: false })).fixedAmount).toBe(0)
  })

  it('a group he only covered as a substitute pays only the substitute bonus', () => {
    const g = statementGroup(base({ coveredOnly: true, rule: { fixed: 999, percent: 50, perSession: 999 }, fixedCounts: true,
      sessions: [{ date: '2026-10-25', n: 2, of: 4, counted: true }], students: [{ student: 'X', preDiscountPaid: 1000 }],
      adjustments: [{ amount: 100, reason: 'Covered session 2', date: '2026-10-25', kind: 'SUBSTITUTE' }] }))
    expect(g.sessionAmount + g.percentAmount + g.fixedAmount).toBe(0)
    expect(g.total).toBe(100)
  })

  it('totals add groups and general bonuses / deductions', () => {
    const a = statementGroup(base({ sessions: [{ date: '2026-10-20', n: 1, of: 4, counted: true }], adjustments: [{ amount: -20, reason: 'late', date: '2026-10-21', kind: 'MANUAL' }] }))
    const b = statementGroup(base({ id: 'g2', label: 'Robots 2 B', coveredOnly: true, adjustments: [{ amount: 100, reason: 'cover', date: '2026-10-25', kind: 'SUBSTITUTE' }] }))
    const t = statementTotals([a, b], [{ amount: 50, reason: 'transport', date: '2026-10-30', kind: 'MANUAL' }])
    expect(t).toEqual({ sessions: 1, onlineSessions: 0, onlineAmount: 0, sessionAmount: 100, percentAmount: 0, fixedAmount: 0, earnings: 100, bonuses: 150, deductions: 20, net: 230 })
  })

  it('slip lines: one earning line per group, then each bonus / deduction', () => {
    const a = statementGroup(base({ sessions: [{ date: '2026-10-20', n: 1, of: 4, counted: true }], adjustments: [{ amount: -20, reason: 'late', date: '2026-10-21', kind: 'MANUAL' }] }))
    expect(slipLinesFromStatement([a])).toEqual([
      { label: 'Robots 1 A', value: 100, isDeduction: false },
      { label: 'Robots 1 A — late', value: 20, isDeduction: true },
    ])
  })

  it('slip lines are never negative: a month where refunds passed the money paid is a deduction (hunt 8/12)', () => {
    const a = { ...statementGroup(base({})), sessionAmount: 0, percentAmount: -75, fixedAmount: 0, adjustments: [] }
    expect(slipLinesFromStatement([a])).toEqual([{ label: 'Robots 1 A', value: 75, isDeduction: true }])
  })

  it('helpers: pre-discount value, month bounds, pay kind', () => {
    expect(preDiscountValue(450, 600, 540)).toBe(500)
    expect(preDiscountValue(300, 600, 600)).toBe(300)
    expect(monthBounds('2026-10')!.from.toISOString()).toBe('2026-10-01T00:00:00.000Z')
    expect(monthBounds('2026-12')!.to.toISOString()).toBe('2027-01-01T00:00:00.000Z')
    expect(monthBounds('2026-13')).toBeNull()
    expect(payKind({ fixed: null, percent: null, perSession: null })).toBe('NONE')
  })

  it('instructor copy hides what each student paid but keeps his share (final test K05)', () => {
    const g = statementGroup(base({ rule: { fixed: null, percent: 30, perSession: 100 }, students: [
      { student: 'Youssef', preDiscountPaid: 850 }, { student: 'Jana', preDiscountPaid: 850 },
    ] }))
    const [h] = hideStudentMoney([g])
    expect(h.students.map((s) => s.preDiscountPaid)).toEqual([0, 0])
    expect(h.students.map((s) => s.student)).toEqual(['Youssef', 'Jana'])
    expect(h.studentShares).toEqual([{ student: 'Youssef', share: 255 }, { student: 'Jana', share: 255 }])
    expect(h.total).toBe(g.total)
    // the original (finance copy) is not touched
    expect(g.students.map((s) => s.preDiscountPaid)).toEqual([850, 850])
  })
})

describe('S2581 the group went to another instructor in the middle of the month', () => {
  const taught = [{ groupId: 'g1', day: '2026-12-04' }, { groupId: 'g1', day: '2026-12-04' }, { groupId: 'g1', day: '2026-12-11' }, { groupId: 'mine', day: '2026-12-05' }, { groupId: 'g2', day: '2026-12-06' }]
  it('his sessions stay on his statement; his own groups and the days he substituted are not repeated', () => {
    const d = formerDays(taught, new Set(['mine']), [{ groupId: 'g2', day: '2026-12-06' }])
    expect([...d.keys()]).toEqual(['g1'])
    expect([...d.get('g1')!]).toEqual(['2026-12-04', '2026-12-11'])
  })
  // owner 25/12: 4,000 paid, 40% = 1,600: Ahmed gave 3 of 4 → 1,200, Sara 1 → 400
  const F = (who: (string | null)[], owners = ['sara'], former = ['ahmed']) => ({ days: who.map((w, i) => ({ day: `2026-12-0${i + 1}`, who: w })), owners: new Set(owners), former: new Set(former) })
  const pay = (part: number, percent: number | null, fixed: number | null = null) => statementGroup({ id: 'g', label: 'A', place: '', rule: { fixed, percent, perSession: null }, fixedCounts: true, fixedPart: part, share: { mine: 0, of: 4 }, students: [{ student: 'x', preDiscountPaid: dividedAmount(4000, 0, part, part) }], adjustments: [], sessions: [] })
  it('S2668: a percentage and a fixed amount are divided by the sessions each one gave', () => {
    const f = F(['ahmed', 'ahmed', 'ahmed', 'sara']), a = shareOf(f, 'ahmed'), s = shareOf(f, 'sara')
    expect([a, s]).toEqual([{ part: 0.75, mine: 3, of: 4 }, { part: 0.25, mine: 1, of: 4 }])
    expect([pay(a.part, 40).total, pay(s.part, 40).total]).toEqual([1200, 400])
    expect([pay(a.part, null, 1000).total, pay(s.part, null, 800).total]).toEqual([750, 200])
  })
  it('one instructor only, a stranger on a list, no session yet: the group is its instructor’s', () => {
    expect(shareOf(F(['sara', 'office'], ['sara'], []), 'sara').part).toBe(1)
    expect(shareOf(F(['ahmed', 'office', null]), 'sara')).toEqual({ part: 0.5, mine: 1, of: 2 })
    expect([shareOf(F([]), 'sara').part, shareOf(F([]), 'ahmed').part]).toEqual([1, 0])
  })
  it('the month after: the earlier money is corrected so both end with their right part', () => {
    const f = F(['ahmed', 'ahmed', 'sara', 'sara']), at = (t: string, d?: string) => shareOf(f, t, d).part
    const ahmed = [dividedAmount(4000, 0, at('ahmed', '2026-12-03'), 1), dividedAmount(0, 4000, at('ahmed'), at('ahmed', '2026-12-03'))]
    expect(ahmed).toEqual([4000, -2000])
    expect(dividedAmount(0, 4000, at('sara'), at('sara', '2026-12-03'))).toBe(2000)
  })
})
