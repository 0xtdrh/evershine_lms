/** S2731: the leave balance of a year. Pure. */
import { z } from 'zod'

export const LEAVE_TYPES = ['CASUAL', 'SICK', 'MATERNITY', 'EMERGENCY', 'OTHER'] as const
export const leaveSettingsSchema = z.object({
  /** days a year for everybody (a person's own number wins) */
  yearDays: z.coerce.number().int().min(0).max(90),
  /** weekly days off: they are never taken from the balance (0 = Sunday) */
  offDays: z.array(z.number().int().min(0).max(6)).max(6),
  /** which kinds use the balance */
  counted: z.array(z.enum(LEAVE_TYPES)).max(5),
})
export type LeaveSettings = z.infer<typeof leaveSettingsSchema>
export const LEAVE_DEFAULTS: LeaveSettings = { yearDays: 21, offDays: [5], counted: ['CASUAL', 'EMERGENCY', 'OTHER'] }

const next = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 86_400_000).toISOString().slice(0, 10)
export interface LeaveRow { type: string; from: string; to: string; status: string }

/** Working days of a leave inside one year: without the weekly days off and the announced holidays. */
export function leaveDays(l: { from: string; to: string }, year: string, s: Pick<LeaveSettings, 'offDays'>, holidays: ReadonlySet<string>): number {
  let n = 0
  const end = l.to < `${year}-12-31` ? l.to : `${year}-12-31`
  for (let d = l.from > `${year}-01-01` ? l.from : `${year}-01-01`; d <= end; d = next(d)) if (!s.offDays.includes(new Date(`${d}T00:00:00Z`).getUTCDay()) && !holidays.has(d)) n++
  return n
}
/** The first year counts only the months left from the hiring month. */
export function yearAllowance(days: number, year: string, hireDate: string | null): number {
  if (!hireDate || hireDate.slice(0, 4) < year) return days
  if (hireDate.slice(0, 4) > year) return 0
  return Math.round((days * (13 - Number(hireDate.slice(5, 7)))) / 12)
}
export interface Balance { year: string; allowance: number; used: number; waiting: number; left: number }
export function balanceOf(rows: LeaveRow[], v: { year: string; days: number; hireDate: string | null }, s: LeaveSettings, holidays: ReadonlySet<string>): Balance {
  const total = (status: string) => rows.filter((r) => r.status === status && s.counted.includes(r.type as never)).reduce((n, r) => n + leaveDays(r, v.year, s, holidays), 0)
  const allowance = yearAllowance(v.days, v.year, v.hireDate), used = total('APPROVED'), waiting = total('PENDING')
  return { year: v.year, allowance, used, waiting, left: allowance - used - waiting }
}
