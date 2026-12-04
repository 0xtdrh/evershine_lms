/**
 * Staff overhaul piece ج (owner 4/12) — an easier permissions page (server). Super Admin only (the routes check).
 * - one screen per ROLE or JOB TITLE: grouped toggles; a role change writes the same RolePermission rows the old
 *   page writes (so both pages agree), a title change goes through lib/job-titles/engine.ts;
 * - «who can?»: for one permission, every role, title, branch setting, personal exception and running temporary grant;
 * - compare two roles / titles / people (differences only);
 * - change log of every permission change (auto audit of RolePermission, JobTitlePermission, UserPermissionOverride,
 *   LocationPermissionOverride, TemporaryGrant, JobTitle);
 * - S305 «view as»: what a role / title / person may do — the menu is worked out on the screen. Read-only, logged.
 */
import { prisma } from '@/lib/prisma'
import { DEFAULT_PERMISSION_MATRIX, rolePagePermission, rolePermission } from '@/lib/rbac'
import { reloadPermissionOverrides } from '@/lib/rbac-overrides'
import { securityAlert } from '@/lib/security/alerts'
import { allResources, setTitlePermissions } from '@/lib/job-titles/engine'
import { ACTIONS, aboveAdmin, isRisky, type Act } from '@/lib/job-titles/rules'
import { effectivePermissions } from '@/lib/staff/engine'
import { RESOURCE_META } from '@/lib/admin/permission-labels'
import { STAFF_ROLES } from '@/lib/staff/rules'
import { parseSubject, type Subject } from './rules'

export class AccessError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}
export const EDITABLE_ROLES = STAFF_ROLES.filter((r) => r !== 'SUPER_ADMIN')
const codeOf = (role: string, r: string, a: string) => ((DEFAULT_PERMISSION_MATRIX as Record<string, Record<string, string[]>>)[role]?.[r] ?? []).includes(a)

export type Cell = { action: Act; allowed: boolean; from: string; base?: boolean; locked?: boolean; risky: boolean }
export type Row = { resource: string; category: string; actions: Cell[] }

/** The full table of one subject (role / title / person): allowed + where it comes from. */
export async function tableOf(s: Subject): Promise<{ label: { en: string; ar: string }; role: string; rows: Row[] }> {
  const resources = allResources()
  const meta = (r: string) => ({ resource: r, category: RESOURCE_META[r]?.category ?? 'Other' })
  if (s.kind === 'ROLE') {
    if (!(STAFF_ROLES as readonly string[]).includes(s.id)) throw new AccessError('NOT_FOUND', 'Unknown role · دور مش معروف', 404)
    return {
      label: { en: s.id, ar: s.id }, role: s.id,
      rows: resources.map((r) => ({ ...meta(r), actions: ACTIONS.map((a) => {
        if (s.id === 'SUPER_ADMIN') return { action: a, allowed: true, from: 'SUPER_ADMIN', risky: isRisky(r, a), locked: true }
        const page = rolePagePermission(s.id, r, a)
        return { action: a, allowed: page ?? codeOf(s.id, r, a), from: page === undefined ? 'CODE' : 'ROLE_PAGE', base: codeOf(s.id, r, a), risky: isRisky(r, a) }
      }) })),
    }
  }
  if (s.kind === 'TITLE') {
    const t = await prisma.jobTitle.findUnique({ where: { id: s.id }, include: { permissions: true } })
    if (!t) throw new AccessError('NOT_FOUND', 'Title not found · المسمّى مش موجود', 404)
    const own = new Map(t.permissions.map((p) => [`${p.resource}:${p.action}`, p.allowed]))
    return {
      label: { en: t.nameEn, ar: t.nameAr }, role: t.baseRole,
      rows: resources.map((r) => ({ ...meta(r), actions: ACTIONS.map((a) => {
        const k = `${r}:${a}`
        const base = rolePermission(t.baseRole, r, a)
        return { action: a, allowed: own.has(k) ? own.get(k)! : base, from: own.has(k) ? 'TITLE' : 'ROLE', base, locked: aboveAdmin(rolePermission, r, a), risky: isRisky(r, a) }
      }) })),
    }
  }
  const p = await effectivePermissions(s.id)
  if (!p) throw new AccessError('NOT_FOUND', 'Person not found · الشخص مش موجود', 404)
  const u = await prisma.user.findUnique({ where: { id: s.id }, select: { email: true } })
  const byRes = new Map(p.table.map((r) => [r.resource, r]))
  return {
    label: { en: u?.email ?? s.id, ar: u?.email ?? s.id }, role: p.role,
    rows: resources.map((r) => ({ ...meta(r), actions: ACTIONS.map((a) => {
      const c = byRes.get(r)?.actions.find((x) => x.action === a)
      return { action: a, allowed: c?.allowed ?? false, from: c?.from ?? 'CODE', risky: isRisky(r, a) }
    }) })),
  }
}

/** Change a ROLE's permissions (Permissions page rows). allowed null = back to the code default. */
export async function setRolePermissions(actorId: string, role: string, changes: { resource: string; action: Act; allowed: boolean | null }[]) {
  if (!(EDITABLE_ROLES as readonly string[]).includes(role)) throw new AccessError('BAD_ROLE', 'This role cannot be changed here · الدور ده مايتغيّرش من هنا')
  const known = new Set(allResources())
  const bad = changes.filter((c) => !known.has(c.resource))
  if (bad.length) throw new AccessError('BAD_RESOURCE', `Unknown: ${bad.map((b) => b.resource).join(', ')}`)
  for (const c of changes) {
    const code = codeOf(role, c.resource, c.action)
    if (c.allowed === null || c.allowed === code) await prisma.rolePermission.deleteMany({ where: { role: role as never, resource: c.resource, action: c.action } })
    else await prisma.rolePermission.upsert({
      where: { role_resource_action: { role: role as never, resource: c.resource, action: c.action } },
      create: { role: role as never, resource: c.resource, action: c.action, isEnabled: c.allowed, createdById: actorId, reason: 'access page' },
      update: { isEnabled: c.allowed, createdById: actorId, reason: 'access page' },
    })
  }
  await reloadPermissionOverrides()
  const risky = changes.filter((c) => c.allowed === true && isRisky(c.resource, c.action))
  await securityAlert('PERMISSIONS', { actorId, text: `${role}: ${changes.map((c) => `${c.resource}:${c.action}=${c.allowed ?? 'default'}`).join(', ')}`, textAr: `${role}: ${changes.length} تغيير${risky.length ? ` (${risky.length} حساس)` : ''}` })
  return tableOf({ kind: 'ROLE', id: role })
}

export async function setSubjectPermissions(actorId: string, s: Subject, changes: { resource: string; action: Act; allowed: boolean | null }[]) {
  if (s.kind === 'ROLE') return setRolePermissions(actorId, s.id, changes)
  if (s.kind === 'TITLE') { await setTitlePermissions(s.id, changes); return tableOf(s) }
  throw new AccessError('BAD_KIND', 'Change a person from the staff page or temporary permissions · الشخص بيتغيّر من صفحة الموظف أو الصلاحيات المؤقتة')
}

/** «Who can?» one permission: roles, titles, branch settings, personal exceptions, temporary grants. */
export async function whoCan(resource: string, action: Act) {
  if (!allResources().includes(resource)) throw new AccessError('BAD_RESOURCE', 'Unknown part · جزء مش معروف')
  const now = new Date()
  const [titles, places, persons, grants, counts] = await Promise.all([
    prisma.jobTitle.findMany({ where: { isActive: true }, include: { permissions: { where: { resource, action } } } }),
    prisma.locationPermissionOverride.findMany({ where: { resource, action }, select: { campusId: true, role: true, allowed: true } }),
    prisma.userPermissionOverride.findMany({ where: { resource, action }, select: { userId: true, allowed: true } }),
    prisma.temporaryGrant.findMany({ where: { resource, revokedAt: null, startsAt: { lte: now }, endsAt: { gt: now } }, select: { userId: true, actions: true, endsAt: true } }),
    prisma.user.groupBy({ by: ['role'], where: { isActive: true, role: { in: [...STAFF_ROLES] as never } }, _count: { _all: true } }),
  ])
  const titlePeople = await prisma.user.groupBy({ by: ['jobTitleId'], where: { isActive: true, jobTitleId: { in: titles.map((t) => t.id) } }, _count: { _all: true } })
  const userIds = [...new Set([...persons.map((p) => p.userId), ...grants.map((g) => g.userId)])]
  const users = new Map((await prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, email: true, role: true } })).map((u) => [u.id, u]))
  const campuses = new Map((await prisma.campus.findMany({ where: { id: { in: places.map((p) => p.campusId) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  return {
    resource, action, risky: isRisky(resource, action),
    roles: STAFF_ROLES.map((role) => {
      const page = role === 'SUPER_ADMIN' ? undefined : rolePagePermission(role, resource, action)
      return { role, allowed: role === 'SUPER_ADMIN' ? true : page ?? codeOf(role, resource, action), from: role === 'SUPER_ADMIN' ? 'SUPER_ADMIN' : page === undefined ? 'CODE' : 'ROLE_PAGE', people: counts.find((c) => c.role === role)?._count._all ?? 0 }
    }),
    titles: titles.map((t) => {
      const own = t.permissions[0]
      return { id: t.id, nameEn: t.nameEn, nameAr: t.nameAr, color: t.color, baseRole: t.baseRole, allowed: own ? own.allowed : rolePermission(t.baseRole, resource, action), own: !!own, people: titlePeople.find((x) => x.jobTitleId === t.id)?._count._all ?? 0 }
    }),
    places: places.map((p) => ({ campus: campuses.get(p.campusId) ?? p.campusId, role: p.role, allowed: p.allowed })),
    persons: persons.map((p) => ({ userId: p.userId, email: users.get(p.userId)?.email ?? p.userId, role: users.get(p.userId)?.role ?? '', allowed: p.allowed })),
    temporary: grants.filter((g) => Array.isArray(g.actions) && (g.actions as string[]).includes(action)).map((g) => ({ userId: g.userId, email: users.get(g.userId)?.email ?? g.userId, endsAt: g.endsAt })),
  }
}

/** Two subjects side by side, only where they differ. */
export async function compare(a: Subject, b: Subject) {
  const [ta, tb] = await Promise.all([tableOf(a), tableOf(b)])
  const mb = new Map(tb.rows.map((r) => [r.resource, r]))
  const diff = ta.rows.flatMap((r) => r.actions.filter((c) => {
    const o = mb.get(r.resource)?.actions.find((x) => x.action === c.action)
    return !!o && o.allowed !== c.allowed
  }).map((c) => ({ resource: r.resource, category: r.category, action: c.action, a: c.allowed, b: !c.allowed })))
  return { a: ta.label, b: tb.label, diff, same: diff.length === 0 }
}

const LOGGED = ['RolePermission', 'JobTitlePermission', 'JobTitle', 'UserPermissionOverride', 'LocationPermissionOverride', 'TemporaryGrant']
/** The change log of permissions: who, when, what, before → after. */
export async function changeLog(take = 100) {
  const rows = await prisma.auditLog.findMany({ where: { entityType: { in: LOGGED } }, orderBy: { timestamp: 'desc' }, take: Math.min(Math.max(take, 1), 300), select: { id: true, userId: true, action: true, entityType: true, entityId: true, changes: true, timestamp: true } })
  const who = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.userId))] } }, select: { id: true, email: true } })).map((u) => [u.id, u.email]))
  return rows.map((r) => {
    const c = (r.changes ?? {}) as Record<string, unknown>
    const rec = (c.after ?? c.before ?? c.set ?? {}) as Record<string, unknown>
    const changed = (c.changed ?? {}) as Record<string, [unknown, unknown]>
    const value = (k: string) => (rec[k] ?? changed[k]?.[1]) as string | boolean | undefined
    const allowedNow = r.action === 'DELETE' ? null : (value('allowed') ?? value('isEnabled') ?? null)
    return {
      id: r.id, at: r.timestamp, by: who.get(r.userId) ?? r.userId, kind: r.entityType, op: r.action,
      role: (value('role') as string) ?? null, resource: (value('resource') as string) ?? null, action: (value('action') as string) ?? null,
      allowed: allowedNow as boolean | null, before: (changed.allowed?.[0] ?? changed.isEnabled?.[0] ?? (c.before as Record<string, unknown> | undefined)?.allowed ?? (c.before as Record<string, unknown> | undefined)?.isEnabled ?? null) as boolean | null,
      count: (c.count as number) ?? null, name: (value('nameAr') as string) ?? null,
    }
  })
}

/** S305: what a role / title / person may do, as the menu needs it ({ resource: actions[] }). Logged. */
export async function viewAs(actorId: string, s: Subject) {
  const t = await tableOf(s)
  const permissions: Record<string, string[]> = {}
  for (const r of t.rows) permissions[r.resource] = r.actions.filter((a) => a.allowed).map((a) => a.action)
  await prisma.auditLog.create({ data: { userId: actorId, action: 'VIEW_AS', entityType: s.kind === 'USER' ? 'User' : s.kind === 'TITLE' ? 'JobTitle' : 'Role', entityId: s.id, changes: { readOnly: true } } }).catch(() => undefined)
  return { label: t.label, role: t.role, permissions }
}

export { parseSubject }
