/**
 * Step 4 (owner 4/12, docs/design-step4.md) — «who may leave», pure rules. Builds on the CRM family health
 * (lib/crm/bodies.ts familyHealth: attendance, last attendance, overdue, complaints, low ratings, renewal NO) and adds the
 * early signs: attendance FALLING (last 4 weeks vs the 4 before), absences in a row, not opening the platform, the cycle
 * ending with no renewal answer. Risk 0–100 (100 = surely leaving). Owner: the call task goes to the SECRETARY first and
 * moves to the BRANCH MANAGER if not closed in 48 hours.
 */
import { familyHealth, type HealthFacts } from '@/lib/crm/bodies'

export interface ChurnFacts extends HealthFacts {
  /** attendance % in the 4 weeks before the last 4 (null = no sessions then) */
  prevAttendancePct: number | null
  /** absences in a row up to the last session */
  absentStreak: number
  /** learning follow-up stage 0–4 (lib/followup: days without opening the lessons) */
  platformStage: number
  /** sessions left in the current cycle (null = unknown) */
  sessionsLeft: number | null
  /** a renewal question was asked and is still unanswered */
  renewalUnanswered: boolean
}
export type Reason = { key: string; en: string; ar: string; points: number }
export interface Churn { risk: number; level: 'LOW' | 'WATCH' | 'HIGH'; reasons: Reason[] }

export const HIGH_RISK = 60
export const WATCH_RISK = 35
export const ESCALATE_HOURS = 48

export function churnRisk(f: ChurnFacts): Churn {
  const base = familyHealth(f)
  const reasons: Reason[] = base.reasons.map((r, i) => ({ key: `health${i}`, ...r, points: 0 }))
  let risk = 100 - base.score
  const add = (key: string, points: number, en: string, ar: string) => { risk += points; reasons.push({ key, en, ar, points }) }
  if (f.attendancePct != null && f.prevAttendancePct != null && f.prevAttendancePct - f.attendancePct >= 20)
    add('falling', 15, `Attendance fell from ${f.prevAttendancePct}% to ${f.attendancePct}%`, `الحضور نزل من ${f.prevAttendancePct}% لـ ${f.attendancePct}%`)
  if (f.absentStreak >= 2) add('streak', f.absentStreak >= 3 ? 20 : 10, `${f.absentStreak} absences in a row`, `غاب ${f.absentStreak} مرات ورا بعض`)
  if (f.platformStage >= 2) add('platform', f.platformStage >= 3 ? 10 : 5, 'Not opening the lessons', 'مش بيفتح الدروس')
  if (f.renewalUnanswered && f.sessionsLeft != null && f.sessionsLeft <= 2) add('renewal', 15, 'Cycle ending, renewal not answered', 'الدورة قرّبت تخلص ومفيش رد على التجديد')
  risk = Math.max(0, Math.min(100, Math.round(risk)))
  return { risk, level: risk >= HIGH_RISK ? 'HIGH' : risk >= WATCH_RISK ? 'WATCH' : 'LOW', reasons }
}

/** Who should call now: the secretary; after 48 hours without closing, the branch manager too. */
export function handlerNow(taskCreatedAt: Date, now: Date, closed: boolean): 'NONE' | 'SECRETARY' | 'BRANCH_MANAGER' {
  if (closed) return 'NONE'
  return now.getTime() - taskCreatedAt.getTime() >= ESCALATE_HOURS * 3_600_000 ? 'BRANCH_MANAGER' : 'SECRETARY'
}

/** A new call task only for HIGH risk, and not again while one is open or within 14 days of the last one. */
export function needsTask(c: Churn, lastTaskAt: Date | null, openTask: boolean, now: Date): boolean {
  if (c.level !== 'HIGH' || openTask) return false
  return !lastTaskAt || now.getTime() - lastTaskAt.getTime() >= 14 * 86_400_000
}
