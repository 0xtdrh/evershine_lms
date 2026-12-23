/**
 * S1719–S1725 «the group will lose» (owner 21/12 + 24/12, docs/design-loss-alert.md) — pure maths, no Prisma.
 * The same costs as the profitability page (lib/profit/rules.ts), worked out BEFORE the month for N students:
 *   income   = N × the cycle price
 *   costs    = instructor (fixed + % of income + per session) + partner % + branch share + company share
 * The branch / company share use the page's own basis (HOURS / INCOME / STUDENTS) at the RATE of the last finished month.
 * Tests: tests/loss-rules.test.ts.
 */
import type { Basis } from '@/lib/profit/rules'

export type LossFlag = 'LOSS' | 'LOW' | 'OK' | 'NONE'
export interface Share { basis: Basis; /** HOURS: EGP per room hour · INCOME: part of income (0.12 = 12%) · STUDENTS: EGP per student */ rate: number }
export interface ForecastInput {
  students: number
  /** price of one student for the cycle */
  price: number
  /** sessions in the cycle */
  sessions: number
  /** room hours in the cycle */
  hours: number
  teacher: { fixed: number; percent: number; perSession: number }
  /** partner's part of the income, % (S1723) */
  partnerPct: number
  branch: Share
  company: Share
  lowMarginPct: number
}
export type CostKind = 'TEACHER' | 'PARTNER' | 'BRANCH' | 'COMPANY'
export interface Forecast {
  students: number
  income: number
  lines: { kind: CostKind; amount: number }[]
  costs: number
  profit: number
  margin: number | null
  flag: LossFlag
  /** the least students for profit ≥ 0 (S1722: the suggested «minimum to start»); null = no number of students covers it */
  breakEven: number | null
  /** the least students for a margin ≥ the low % */
  healthyAt: number | null
  /** the price per student that covers the costs with the students of today (null when 0 students / impossible) */
  priceToBreakEven: number | null
}

const r2 = (n: number) => Math.round(n * 100) / 100
const pos = (n: unknown) => (Number.isFinite(Number(n)) && Number(n) > 0 ? Number(n) : 0)

/** Costs as «fixed + per student»: everything in this model is a straight line in the number of students. */
export function costShape(i: Omit<ForecastInput, 'students' | 'lowMarginPct'>) {
  const price = pos(i.price)
  const part = (s: Share) => ({
    fixed: s.basis === 'HOURS' ? pos(s.rate) * pos(i.hours) : 0,
    pct: s.basis === 'INCOME' ? pos(s.rate) : 0,
    perHead: s.basis === 'STUDENTS' ? pos(s.rate) : 0,
  })
  const b = part(i.branch), c = part(i.company)
  const teacherFixed = pos(i.teacher.fixed) + pos(i.teacher.perSession) * pos(i.sessions)
  const pctSum = pos(i.teacher.percent) / 100 + pos(i.partnerPct) / 100 + b.pct + c.pct
  return { price, teacherFixed, branch: b, company: c, fixed: teacherFixed + b.fixed + c.fixed, pctSum, perHead: b.perHead + c.perHead }
}

/** The least n ≥ 1 with n × (price × (1 − pct − keep) − perHead) ≥ fixed; null when no n is enough. */
function leastStudents(fixed: number, price: number, pctSum: number, perHead: number, keep: number): number | null {
  const gain = price * (1 - pctSum - keep) - perHead
  if (price <= 0 || gain <= 0) return null
  return Math.max(1, Math.ceil(fixed / gain - 1e-9))
}

export function forecast(i: ForecastInput): Forecast {
  const s = costShape(i)
  const n = Math.max(0, Math.floor(pos(i.students)))
  const income = r2(n * s.price)
  const lines: Forecast['lines'] = [
    { kind: 'TEACHER', amount: r2(s.teacherFixed + income * (pos(i.teacher.percent) / 100)) },
    { kind: 'PARTNER', amount: r2(income * (pos(i.partnerPct) / 100)) },
    { kind: 'BRANCH', amount: r2(s.branch.fixed + income * s.branch.pct + n * s.branch.perHead) },
    { kind: 'COMPANY', amount: r2(s.company.fixed + income * s.company.pct + n * s.company.perHead) },
  ].filter((l) => l.amount > 0) as Forecast['lines']
  const costs = r2(lines.reduce((a, l) => a + l.amount, 0))
  const profit = r2(income - costs)
  const margin = income > 0 ? r2((profit / income) * 100) : null
  const low = Math.min(90, Math.max(0, Number(i.lowMarginPct) || 0))
  const flag: LossFlag = s.price <= 0 ? 'NONE' : n === 0 ? (costs > 0 ? 'LOSS' : 'NONE') : profit < 0 ? 'LOSS' : margin !== null && margin < low ? 'LOW' : 'OK'
  const priceToBreakEven = n > 0 && s.pctSum < 1 ? Math.ceil((s.fixed + n * s.perHead) / (n * (1 - s.pctSum))) : null
  return {
    students: n, income, lines, costs, profit, margin, flag,
    breakEven: leastStudents(s.fixed, s.price, s.pctSum, s.perHead, 0),
    healthyAt: leastStudents(s.fixed, s.price, s.pctSum, s.perHead, low / 100),
    priceToBreakEven,
  }
}

const SEVERITY: Record<string, number> = { LOSS: 2, LOW: 1 }
export const severity = (f: string | null | undefined) => (f ? SEVERITY[f] ?? 0 : 0)

/**
 * S1720: tell people only when it gets worse — a new red / yellow, yellow → red, or fewer students than at the last alert.
 * «Open it anyway» (S2464) keeps it quiet while the group has at least the students it had when it was approved.
 */
export function alertNeeded(prev: { alertedFlag: string | null; alertedStudents: number | null; overrideStudents: number | null } | null, now: { flag: LossFlag; students: number }): boolean {
  if (severity(now.flag) === 0 || now.students < 1) return false
  if (prev?.overrideStudents != null && now.students >= prev.overrideStudents) return false
  if (!prev?.alertedFlag || severity(prev.alertedFlag) === 0) return true
  if (severity(now.flag) > severity(prev.alertedFlag)) return true
  return prev.alertedStudents != null && now.students < prev.alertedStudents
}

/** «Open it anyway» stops counting once the group has fewer students than when it was approved. */
export const overrideHolds = (overrideStudents: number | null | undefined, students: number) => overrideStudents != null && students >= overrideStudents

export interface FixInput {
  students: number
  breakEven: number | null
  priceToBreakEven: number | null
  price: number
  /** groups of the same level in the same place with free seats */
  merge: { id: string; name: string; seats: number | null; students: number }[]
  /** online groups of the same level */
  online: { id: string; name: string }[]
  waiting: number
  /** the branch part of the costs (0–1) */
  branchPart: number
}
export interface Fix { key: 'MORE' | 'WAITING' | 'MERGE' | 'ONLINE' | 'PRICE' | 'TIME'; en: string; ar: string; href?: string }

/** S1721: what can be done about it — most useful first. */
export function suggestFixes(f: FixInput): Fix[] {
  const out: Fix[] = []
  const missing = f.breakEven != null ? Math.max(0, f.breakEven - f.students) : null
  if (f.waiting > 0) out.push({ key: 'WAITING', en: `${f.waiting} children wait for this level — offer them the seats`, ar: `فيه ${f.waiting} طفل مستنيين المستوى ده — اعرض عليهم الأماكن`, href: '/dashboard/waiting-list' })
  const fits = f.merge.filter((m) => m.seats == null || m.seats >= f.students).slice(0, 2)
  for (const m of fits) out.push({ key: 'MERGE', en: `Merge with ${m.name} (${m.students} students${m.seats != null ? `, ${m.seats} free seats` : ''})`, ar: `ادمجه مع ${m.name} (فيه ${m.students} طالب${m.seats != null ? `، و${m.seats} أماكن فاضية` : ''})`, href: `/dashboard/groups?group=${m.id}` })
  for (const o of f.online.slice(0, 1)) out.push({ key: 'ONLINE', en: `Move them online: ${o.name}`, ar: `انقلهم أونلاين: ${o.name}`, href: `/dashboard/groups?group=${o.id}` })
  if (missing) out.push({ key: 'MORE', en: `${missing} more student${missing === 1 ? '' : 's'} and it stops losing`, ar: `${missing} طالب كمان ويبطّل يخسر` })
  if (f.priceToBreakEven != null && f.priceToBreakEven > f.price) out.push({ key: 'PRICE', en: `Another price: ${f.priceToBreakEven.toLocaleString('en-US')} EGP per student covers it with ${f.students}`, ar: `سعر تاني: ${f.priceToBreakEven.toLocaleString('en-US')} جنيه للطالب يغطي التكلفة بـ ${f.students} طالب` })
  if (f.branchPart >= 1 / 3) out.push({ key: 'TIME', en: 'A cheaper time: the branch costs are a big part — a quieter time / a smaller room', ar: 'ميعاد أرخص: مصاريف الفرع جزء كبير — ميعاد أهدى أو أوضة أصغر' })
  return out
}

/** S1725: the reminder day of the month (1–28) has come. */
export const reminderDue = (today: string, day: number) => Number(today.slice(8, 10)) >= Math.min(28, Math.max(1, Math.round(day) || 3))

/** The month before `ym` (YYYY-MM). */
export function monthBefore(ym: string): string {
  const [y, m] = ym.split('-').map(Number)
  return new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7)
}

/** The cycle: sessions + room hours (a monthly level = its sessions ÷ months; else the whole level). */
export function cycleOf(level: { pricingType?: string | null; numberOfSessions?: number | null; numberOfMonths?: number | null } | null, slotsPerWeek: number, minutes: number) {
  const total = Number(level?.numberOfSessions) || 0
  const months = Math.max(1, Number(level?.numberOfMonths) || 1)
  const sessions = total > 0 ? (level?.pricingType === 'MONTHLY' || !level?.pricingType ? Math.round(total / months) : total) : Math.max(1, slotsPerWeek) * 4
  return { sessions, hours: r2((sessions * Math.max(15, minutes || 90)) / 60) }
}
