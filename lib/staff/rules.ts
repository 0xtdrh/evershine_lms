/**
 * Staff overhaul piece أ (owner 4/12, docs/design-staff-and-permissions.md) — one «Staff» page. Pure rules.
 * Explains each permission of one person and WHERE it comes from, in the same order checkPermission uses:
 * temporary grant / personal exception > place > job title > Permissions page (role) > code. Super Admin = everything.
 */
import { z } from 'zod'
import { isRealDay } from '@/lib/validation/day'

export const STAFF_ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER'] as const
export type StaffRole = (typeof STAFF_ROLES)[number]
export const isStaffRole = (r: string): r is StaffRole => (STAFF_ROLES as readonly string[]).includes(r)

export type Source = 'SUPER_ADMIN' | 'TEMPORARY' | 'PERSON' | 'PLACE' | 'TITLE' | 'ROLE_PAGE' | 'CODE'
export const SOURCE_LABEL: Record<Source, [string, string]> = {
  SUPER_ADMIN: ['Super Admin (everything)', 'سوبر أدمن (كل حاجة)'],
  TEMPORARY: ['Temporary permission', 'صلاحية مؤقتة'],
  PERSON: ['Personal exception', 'استثناء شخصي'],
  PLACE: ['Branch setting', 'إعداد الفرع'],
  TITLE: ['Job title', 'المسمّى الوظيفي'],
  ROLE_PAGE: ['Permissions page (role)', 'صفحة الصلاحيات (الدور)'],
  CODE: ['Default for the role', 'الافتراضي للدور'],
}

export type Layers = {
  role: string
  temporary: Set<string>
  person: Map<string, boolean>
  place: Map<string, boolean>
  title: Map<string, boolean> | null
  rolePage: (resource: string, action: string) => boolean | undefined
  code: (resource: string, action: string) => boolean
}

/** One permission: allowed? and the layer that decided it (same order as lib/rbac.ts checkPermission). */
export function explain(l: Layers, resource: string, action: string): { allowed: boolean; from: Source } {
  if (l.role === 'SUPER_ADMIN') return { allowed: true, from: 'SUPER_ADMIN' }
  const k = `${resource}:${action}`
  // a temporary grant is written into the person layer while it runs; a personal «no» set by hand is overruled by it
  if (l.temporary.has(k)) return { allowed: true, from: 'TEMPORARY' }
  if (l.person.has(k)) return { allowed: l.person.get(k)!, from: 'PERSON' }
  if (l.place.has(k)) return { allowed: l.place.get(k)!, from: 'PLACE' }
  if (l.title?.has(k)) return { allowed: l.title.get(k)!, from: 'TITLE' }
  const page = l.rolePage(resource, action)
  if (page !== undefined) return { allowed: page, from: 'ROLE_PAGE' }
  return { allowed: l.code(resource, action), from: 'CODE' }
}

/** Status shown in the list: an inactive account is «stopped»; an approved leave covering today is «on leave». */
export type StaffStatus = 'ACTIVE' | 'STOPPED' | 'ON_LEAVE'
export function staffStatus(isActive: boolean, onLeaveToday: boolean): StaffStatus {
  if (!isActive) return 'STOPPED'
  return onLeaveToday ? 'ON_LEAVE' : 'ACTIVE'
}

/** S309: a direct manager must be another ACTIVE staff member, never the person, and never make a loop. */
export function managerProblem(userId: string, managerId: string | null, managersOf: Map<string, string | null>): string | null {
  if (!managerId) return null
  if (managerId === userId) return 'SELF'
  let cur: string | null | undefined = managerId
  const seen = new Set<string>()
  while (cur) {
    if (cur === userId) return 'LOOP'
    if (seen.has(cur)) break
    seen.add(cur)
    cur = managersOf.get(cur) ?? null
  }
  return null
}

/** S307 end of service: what to hand over and to whom. */
export const endServiceSchema = z.object({
  reason: z.string().trim().min(3).max(300),
  /** who takes their open tasks, CRM contacts and groups (null = leave them for a manager to pick) */
  handTo: z.string().min(5).max(40).nullable(),
  moveTasks: z.boolean().default(true),
  moveCrm: z.boolean().default(true),
  moveGroups: z.boolean().default(false),
  /** S849: a substitute per group (null = nobody yet); wins over moveGroups */
  groups: z.array(z.object({ groupId: z.string().min(1).max(40), teacherId: z.string().min(1).max(40).nullable() })).max(100).nullish(),
  /** S2523: the clashes were shown and accepted */
  goAhead: z.boolean().optional(),
  /** S2678: the last working day (YYYY-MM-DD); today or later = the account stops by itself the morning after. null = now */
  lastDay: z.string().refine((d) => d.length === 10 && isRealDay(d), 'Not a real date · التاريخ ده مش موجود').nullish(),
})
export type EndService = z.infer<typeof endServiceSchema>

export const filtersSchema = z.object({
  q: z.string().trim().max(80).optional(),
  role: z.string().max(20).optional(),
  titleId: z.string().max(40).optional(),
  campusId: z.string().max(40).optional(),
  status: z.enum(['ACTIVE', 'STOPPED', 'ON_LEAVE', 'ALL']).optional(),
})

/** Search text match (name, e-mail, phone, title in either language). */
export function matches(q: string | undefined, parts: (string | null | undefined)[]): boolean {
  const s = (q ?? '').trim().toLowerCase()
  if (!s) return true
  return parts.some((p) => (p ?? '').toLowerCase().includes(s))
}

/**
 * S2583: what would stay with someone whose account stops — the question on «stop» and «end of service» named none of it, and a
 * running group could be left with an instructor who cannot sign in. `takes` = what the chosen person takes over. Pure.
 */
export function leftBehind(h: { openTasks: number; crmOwned: number; groups: number }, takes: { tasks?: boolean; crm?: boolean; groups?: boolean } = {}): { groups: number; tasks: number; crm: number } | null {
  const left = { groups: takes.groups ? 0 : h.groups, tasks: takes.tasks ? 0 : h.openTasks, crm: takes.crm ? 0 : h.crmOwned }
  return left.groups + left.tasks + left.crm > 0 ? left : null
}
