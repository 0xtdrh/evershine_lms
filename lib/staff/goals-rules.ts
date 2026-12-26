/** S2684: a goal per job, measured with the same numbers as the team rankings. Pure. */
import { z } from 'zod'
import type { Metric } from '@/lib/team/rules'

/** key = a role or «T:<job title id>» or «U:<person>»: the person's own goal wins, then the title, then the role. */
export const goalsSchema = z.record(z.string().regex(/^([A-Z_]{4,20}|[TU]:[\w-]{5,40})$/), z.record(z.string().regex(/^[a-zA-Z]{3,20}$/), z.number().min(0).max(10_000_000))).refine((v) => Object.keys(v).length <= 200, 'Too many rows · صفوف كتير')
export type Goals = z.infer<typeof goalsSchema>
export function goalFor(g: Goals, who: { userId: string; role: string; titleId?: string | null }, metric: string): number | null {
  return g[`U:${who.userId}`]?.[metric] ?? (who.titleId ? g[`T:${who.titleId}`]?.[metric] : undefined) ?? g[who.role]?.[metric] ?? null
}
/** The goals before anybody writes any (owner 26/12): every instructor keeps 80% attendance. A cleared table stays empty. */
export const FIRST_GOALS: Goals = { TEACHER: { attendance: 80 } }
export type GoalState = 'MET' | 'NEAR' | 'FAR' | 'NO_NUMBER'
/** Reached · within a tenth of it · far. A missing number is never a zero. */
export function goalState(value: number | null | undefined, goal: number, dir: Metric['dir']): GoalState {
  if (value === null || value === undefined) return 'NO_NUMBER'
  if (dir === 'HIGH') return value >= goal ? 'MET' : value >= goal * 0.9 ? 'NEAR' : 'FAR'
  return value <= goal ? 'MET' : value <= goal * 1.1 ? 'NEAR' : 'FAR'
}
/** Numbers that add up over a month (bookings, money) are compared with the part of the month that passed. */
export const ADDS_UP = ['bookings', 'collected']
export const pacedGoal = (metric: string, goal: number, part: number) => (ADDS_UP.includes(metric) ? goal * Math.min(1, Math.max(0, part)) : goal)
