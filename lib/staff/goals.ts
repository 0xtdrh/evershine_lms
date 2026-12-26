/** S2684 (server): the goals of each job beside this month's numbers — the same numbers as the team rankings. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import type { Who } from '@/lib/places/server'
import { STAFF_METRICS, TEACHER_METRICS, teamNumbers } from '@/lib/team/engine'
import { FIRST_GOALS, goalFor, goalsSchema, goalState, pacedGoal, type Goals } from './goals-rules'
import { staffList } from './engine'

const KEY = 'staff.goals'
export async function goals(): Promise<Goals> { const v = goalsSchema.safeParse((await getSetting<unknown>(KEY, null)) ?? FIRST_GOALS); return v.success ? v.data : {} }
export const saveGoals = (v: Goals, userId: string) => setSetting(KEY, v, userId)

export async function goalsBoard(viewer: Who & { role: string }, ym: string, only?: string) {
  const g = await goals(), users = await prisma.user.findMany({ where: { isActive: true, role: { notIn: ['SUPER_ADMIN', 'PARENT', 'GUARDIAN', 'STUDENT'] }, ...(only && { id: only }) }, select: { id: true, role: true, jobTitleId: true } })
  const wanted = users.filter((u) => (u.role === 'TEACHER' ? TEACHER_METRICS : STAFF_METRICS).some((m) => goalFor(g, { userId: u.id, role: u.role, titleId: u.jobTitleId }, m.key) !== null))
  if (!wanted.length) return []
  const seen = only ? null : new Map((await staffList(viewer, { status: 'ACTIVE' })).map((p) => [p.id, p.name]))
  const numbers = await teamNumbers(ym), today = cairoToday(), days = new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)), 0)).getUTCDate(), part = ym < today.slice(0, 7) ? 1 : Number(today.slice(8)) / days
  return wanted.filter((u) => !seen || seen.has(u.id)).map((u) => ({
    id: u.id, name: seen?.get(u.id) ?? '', role: u.role,
    goals: (u.role === 'TEACHER' ? TEACHER_METRICS : STAFF_METRICS).flatMap((m) => {
      const goal = goalFor(g, { userId: u.id, role: u.role, titleId: u.jobTitleId }, m.key)
      if (goal === null) return []
      const value = numbers.get(u.id)?.[m.key] ?? null
      return [{ key: m.key, en: m.en, ar: m.ar, unit: m.unit ?? '', dir: m.dir, goal, value, state: goalState(value, pacedGoal(m.key, goal, part), m.dir) }]
    }),
  })).sort((a, b) => b.goals.filter((x) => x.state === 'FAR').length - a.goals.filter((x) => x.state === 'FAR').length || a.name.localeCompare(b.name))
}
