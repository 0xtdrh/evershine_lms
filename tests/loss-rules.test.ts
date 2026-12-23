/** S1719–S1725 + S2433 (owner 21/12 + 24/12): «the group will lose» + who receives each notification — pure rules. */
import { describe, expect, it } from 'vitest'
import { alertNeeded, costShape, cycleOf, forecast, monthBefore, overrideHolds, reminderDue, suggestFixes, type ForecastInput } from '@/lib/loss/rules'
import { cleanRules, digestText, pickRecipients } from '@/lib/notifications/recipients-rules'

const base: ForecastInput = {
  students: 4, price: 1000, sessions: 8, hours: 12,
  teacher: { fixed: 0, percent: 0, perSession: 300 },
  partnerPct: 0,
  branch: { basis: 'HOURS', rate: 100 },
  company: { basis: 'INCOME', rate: 0.1 },
  lowMarginPct: 15,
}

describe('forecast', () => {
  it('works out income, costs and profit for N students', () => {
    const f = forecast(base)
    // income 4000; instructor 8×300 = 2400; branch 12×100 = 1200; company 10% = 400
    expect(f.income).toBe(4000)
    expect(f.lines).toEqual([{ kind: 'TEACHER', amount: 2400 }, { kind: 'BRANCH', amount: 1200 }, { kind: 'COMPANY', amount: 400 }])
    expect(f.costs).toBe(4000)
    expect(f.profit).toBe(0)
    expect(f.flag).toBe('LOW') // 0% < 15%
  })
  it('red under the break-even, yellow under the low %, green above', () => {
    expect(forecast({ ...base, students: 3 }).flag).toBe('LOSS')
    expect(forecast({ ...base, students: 4 }).flag).toBe('LOW') // profit 0 → margin 0%
    expect(forecast({ ...base, students: 8 }).flag).toBe('OK')
  })
  it('break-even = the least students with profit ≥ 0; healthy = margin ≥ the low %', () => {
    const f = forecast(base)
    // fixed 3600, each student brings 1000 × (1 − 0.1) = 900 → 4
    expect(f.breakEven).toBe(4)
    // healthy: 1000 × (1 − 0.1 − 0.15) = 750 → 3600 / 750 = 4.8 → 5
    expect(f.healthyAt).toBe(5)
    expect(forecast({ ...base, students: 5 }).flag).toBe('OK')
    expect(forecast({ ...base, students: 5 }).margin).toBe(18)
  })
  it('the instructor % and the partner part (S1723) are taken from each student', () => {
    const f = forecast({ ...base, teacher: { fixed: 0, percent: 40, perSession: 0 }, partnerPct: 20, branch: { basis: 'HOURS', rate: 0 }, company: { basis: 'INCOME', rate: 0 } })
    expect(f.lines.find((l) => l.kind === 'PARTNER')?.amount).toBe(800)
    expect(f.profit).toBe(1600)
    expect(f.breakEven).toBe(1)
  })
  it('no number of students covers it when the % take everything', () => {
    const f = forecast({ ...base, teacher: { fixed: 500, percent: 60, perSession: 0 }, partnerPct: 40 })
    expect(f.breakEven).toBeNull()
    expect(f.flag).toBe('LOSS')
    expect(f.priceToBreakEven).toBeNull()
  })
  it('the price that covers it with the students of today', () => {
    const f = forecast({ ...base, students: 2 })
    // (3600 + 0) / (2 × 0.9) = 2000
    expect(f.priceToBreakEven).toBe(2000)
    expect(forecast({ ...base, students: 2, price: 2000 }).profit).toBe(0)
  })
  it('a price of 0 = not enough to tell; 0 students with costs = red', () => {
    expect(forecast({ ...base, price: 0 }).flag).toBe('NONE')
    expect(forecast({ ...base, students: 0 }).flag).toBe('LOSS')
  })
  it('a STUDENTS basis costs per head', () => {
    const s = costShape({ ...base, branch: { basis: 'STUDENTS', rate: 50 } })
    expect(s.perHead).toBe(50)
    expect(forecast({ ...base, branch: { basis: 'STUDENTS', rate: 50 } }).lines.find((l) => l.kind === 'BRANCH')?.amount).toBe(200)
  })
})

describe('when to tell people (S1720)', () => {
  const none = { alertedFlag: null, alertedStudents: null, overrideStudents: null }
  it('first red / yellow is told, green never', () => {
    expect(alertNeeded(null, { flag: 'LOSS', students: 3 })).toBe(true)
    expect(alertNeeded(none, { flag: 'LOW', students: 3 })).toBe(true)
    expect(alertNeeded(none, { flag: 'OK', students: 3 })).toBe(false)
    expect(alertNeeded(none, { flag: 'LOSS', students: 0 })).toBe(false)
  })
  it('only when it gets worse: yellow → red, or fewer students', () => {
    expect(alertNeeded({ ...none, alertedFlag: 'LOW', alertedStudents: 4 }, { flag: 'LOSS', students: 4 })).toBe(true)
    expect(alertNeeded({ ...none, alertedFlag: 'LOSS', alertedStudents: 4 }, { flag: 'LOSS', students: 4 })).toBe(false)
    expect(alertNeeded({ ...none, alertedFlag: 'LOSS', alertedStudents: 4 }, { flag: 'LOSS', students: 3 })).toBe(true)
    expect(alertNeeded({ ...none, alertedFlag: 'LOSS', alertedStudents: 4 }, { flag: 'LOW', students: 5 })).toBe(false)
  })
  it('«open it anyway» keeps it quiet while the students stay (S2464)', () => {
    expect(alertNeeded({ ...none, overrideStudents: 3 }, { flag: 'LOSS', students: 3 })).toBe(false)
    expect(alertNeeded({ ...none, overrideStudents: 3 }, { flag: 'LOSS', students: 2 })).toBe(true)
    expect(overrideHolds(3, 4)).toBe(true)
    expect(overrideHolds(3, 2)).toBe(false)
    expect(overrideHolds(null, 2)).toBe(false)
  })
})

describe('what to do (S1721)', () => {
  it('waiting list first, then merge / online / more students / price / time', () => {
    const fixes = suggestFixes({ students: 2, breakEven: 4, priceToBreakEven: 2000, price: 1000, waiting: 3, branchPart: 0.4, merge: [{ id: 'g2', name: 'Robotics B', seats: 5, students: 6 }, { id: 'g3', name: 'Full one', seats: 1, students: 9 }], online: [{ id: 'g4', name: 'Online A' }] })
    expect(fixes.map((f) => f.key)).toEqual(['WAITING', 'MERGE', 'ONLINE', 'MORE', 'PRICE', 'TIME'])
    expect(fixes[1].ar).toContain('Robotics B')
    expect(fixes[3].ar).toContain('2 طالب كمان')
  })
  it('nothing silly: no price idea when the price already covers it, no merge into a group with no room', () => {
    const fixes = suggestFixes({ students: 5, breakEven: 6, priceToBreakEven: 900, price: 1000, waiting: 0, branchPart: 0.1, merge: [{ id: 'g3', name: 'Full', seats: 2, students: 9 }], online: [] })
    expect(fixes.map((f) => f.key)).toEqual(['MORE'])
  })
})

describe('the cycle + dates', () => {
  it('a monthly level = its sessions ÷ months; a full-level price = all sessions; no level = 4 weeks of slots', () => {
    expect(cycleOf({ pricingType: 'MONTHLY', numberOfSessions: 24, numberOfMonths: 3 }, 2, 90)).toEqual({ sessions: 8, hours: 12 })
    expect(cycleOf({ pricingType: 'FULL_LEVEL', numberOfSessions: 12, numberOfMonths: 3 }, 1, 60)).toEqual({ sessions: 12, hours: 12 })
    expect(cycleOf(null, 2, 120)).toEqual({ sessions: 8, hours: 16 })
  })
  it('the expenses reminder from its day of the month (S1725)', () => {
    expect(reminderDue('2026-12-02', 3)).toBe(false)
    expect(reminderDue('2026-12-03', 3)).toBe(true)
    expect(reminderDue('2026-12-20', 3)).toBe(true)
    expect(reminderDue('2026-12-28', 40)).toBe(true) // capped at 28
    expect(monthBefore('2027-01')).toBe('2026-12')
  })
})

describe('who receives it (S2433)', () => {
  const people = [
    { id: 'owner', role: 'SUPER_ADMIN' }, { id: 'bm', role: 'BRANCH_MANAGER' }, { id: 'admin', role: 'ADMIN', jobTitleId: 'ops' },
  ]
  it('no rule = exactly today\'s people', () => {
    expect(pickRecipients(people, null)).toEqual({ now: ['owner', 'bm', 'admin'], held: [] })
  })
  it('roles keep only those roles; named people always; extra people of the place are added', () => {
    const r = pickRecipients(people, { roles: ['BRANCH_MANAGER', 'SECRETARY'], jobTitleIds: [], userIds: ['owner'], ownerDigest: false }, [{ id: 'sec', role: 'SECRETARY' }])
    expect(r.now.sort()).toEqual(['bm', 'owner', 'sec'])
  })
  it('a job title chooses its people', () => {
    expect(pickRecipients(people, { roles: [], jobTitleIds: ['ops'], userIds: [], ownerDigest: false }).now).toEqual(['admin'])
  })
  it('«the owner gets a summary only»: Super Admins wait for the summary, the rest get it now', () => {
    expect(pickRecipients(people, { roles: [], jobTitleIds: [], userIds: [], ownerDigest: true })).toEqual({ now: ['bm', 'admin'], held: ['owner'] })
    // only the branch manager now, and the owner still gets his summary
    expect(pickRecipients(people, { roles: ['BRANCH_MANAGER'], jobTitleIds: [], userIds: [], ownerDigest: true })).toEqual({ now: ['bm'], held: ['owner'] })
    // without the summary switch the owner is simply left out
    expect(pickRecipients(people, { roles: ['BRANCH_MANAGER'], jobTitleIds: [], userIds: [], ownerDigest: false })).toEqual({ now: ['bm'], held: [] })
    // an owner named by hand still gets it at once
    expect(pickRecipients(people, { roles: ['BRANCH_MANAGER'], jobTitleIds: [], userIds: ['owner'], ownerDigest: true }).held).toEqual([])
  })
  it('cleaning: unknown events / roles dropped, an empty rule = back to today', () => {
    const r = cleanRules({ GROUP_LOSS: { roles: ['BRANCH_MANAGER', 'HACKER'], userIds: ['u1', 'u1'], ownerDigest: true }, NOPE: { roles: ['ADMIN'] }, WORK_TASK: { roles: [] } }, ['GROUP_LOSS', 'WORK_TASK'])
    expect(r).toEqual({ GROUP_LOSS: { roles: ['BRANCH_MANAGER'], jobTitleIds: [], userIds: ['u1'], ownerDigest: true } })
    expect(cleanRules('bad', ['GROUP_LOSS'])).toEqual({})
  })
  it('the evening summary counts by event', () => {
    const t = digestText([{ type: 'GROUP_LOSS', title: 'a' }, { type: 'GROUP_LOSS', title: 'b' }, { type: 'WORK_TASK_LATE', title: 'c' }], (x) => (x === 'GROUP_LOSS' ? ['Group may lose', 'جروب ممكن يخسر'] : ['Late tasks', 'مهام متأخرة']))
    expect(t.titleAr).toContain('3')
    expect(t.messageAr).toBe('جروب ممكن يخسر: 2 · مهام متأخرة: 1')
  })
})
