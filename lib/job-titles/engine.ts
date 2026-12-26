/**
 * Staff overhaul piece ب (owner 4/12) — job titles (server). Pure rules: ./rules.ts. Only a Super Admin changes titles
 * (the routes check). Every change clears the permission cache so it works within seconds.
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { DEFAULT_PERMISSION_MATRIX, rolePermission } from '@/lib/rbac'
import { forgetPermissionContext } from '@/lib/permission-context'
import { RESOURCE_META } from '@/lib/admin/permission-labels'
import { ACTIONS, aboveAdmin, effective, isRisky, LATER_TITLES, READY_TITLES, riskyExtras, type Act } from './rules'

export class TitleError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}
const SEEDED = 'jobTitles.seeded'

/** The ready titles (owner 4/12 + «مسؤول مخزون» 24/12), each made once. */
export async function ensureReadyTitles(userId?: string) {
  const seeded = await getSetting<boolean>(SEEDED, false)
  // KITS 24/12: a title added later is made once on a database that was already seeded (a deleted one never comes back)
  const later = seeded ? (await Promise.all(Object.entries(LATER_TITLES).map(async ([k, flag]) => ((await getSetting<boolean>(flag, false)) ? null : k)))).filter((k): k is string => !!k) : []
  if (seeded && !later.length) return
  for (const t of READY_TITLES.filter((x) => !seeded || later.includes(x.key))) {
    const had = await prisma.jobTitle.findUnique({ where: { key: t.key } })
    if (had) continue
    await prisma.jobTitle.create({
      data: {
        key: t.key, nameEn: t.nameEn, nameAr: t.nameAr, baseRole: t.baseRole, color: t.color, description: t.description, createdById: userId ?? null,
        permissions: { create: t.rows.filter((r) => !(r.allowed && aboveAdmin(rolePermission, r.resource, r.action))) },
      },
    })
  }
  for (const [, flag] of Object.entries(LATER_TITLES)) await setSetting(flag, true, userId)
  await setSetting(SEEDED, true, userId)
}

export function allResources(): string[] {
  const set = new Set<string>([...Object.keys((DEFAULT_PERMISSION_MATRIX as Record<string, Record<string, unknown>>).ADMIN ?? {}), ...Object.keys(RESOURCE_META)])
  return [...set].sort()
}

const rowsMap = (rows: { resource: string; action: string; allowed: boolean }[]) => new Map(rows.map((r) => [`${r.resource}:${r.action}`, r.allowed]))

export async function listTitles() {
  const titles = await prisma.jobTitle.findMany({ orderBy: [{ isActive: 'desc' }, { sortOrder: 'asc' }, { nameEn: 'asc' }], include: { permissions: { select: { resource: true, action: true, allowed: true } } } })
  const counts = await prisma.user.groupBy({ by: ['jobTitleId'], where: { jobTitleId: { in: titles.map((t) => t.id) }, isActive: true }, _count: { _all: true } })
  return titles.map(({ permissions, ...t }) => ({
    ...t,
    people: counts.find((c) => c.jobTitleId === t.id)?._count._all ?? 0,
    changes: permissions.length,
    added: permissions.filter((p) => p.allowed).length,
    removed: permissions.filter((p) => !p.allowed).length,
    risky: riskyExtras(rowsMap(permissions), rolePermission, t.baseRole),
  }))
}

/** One title with the whole table: every resource × action, its state, where it comes from, risky / not allowed. */
export async function titleDetail(id: string) {
  const t = await prisma.jobTitle.findUnique({ where: { id }, include: { permissions: true } })
  if (!t) return null
  const rows = rowsMap(t.permissions)
  const people = await prisma.user.findMany({ where: { jobTitleId: id }, select: { id: true, email: true, isActive: true, role: true }, take: 300 })
  const table = allResources().map((resource) => ({
    resource,
    label: RESOURCE_META[resource]?.label ?? resource.replace(/_/g, ' '),
    category: RESOURCE_META[resource]?.category ?? 'Other',
    actions: ACTIONS.map((action) => {
      const e = effective(rows, rolePermission, t.baseRole, resource, action)
      return { action, allowed: e.allowed, from: e.from, base: rolePermission(t.baseRole, resource, action), locked: aboveAdmin(rolePermission, resource, action), risky: isRisky(resource, action) }
    }),
  }))
  return { title: { ...t, permissions: undefined }, table, people, risky: riskyExtras(rows, rolePermission, t.baseRole) }
}

export async function createTitle(userId: string, v: { nameEn: string; nameAr: string; baseRole: string; color?: string | null; description?: string | null }) {
  const t = await prisma.jobTitle.create({ data: { nameEn: v.nameEn, nameAr: v.nameAr, baseRole: v.baseRole, color: v.color ?? null, description: v.description ?? null, createdById: userId } })
  return t
}

export async function updateTitle(id: string, v: { nameEn: string; nameAr: string; baseRole: string; color?: string | null; description?: string | null; isActive?: boolean }) {
  const t = await prisma.jobTitle.findUnique({ where: { id } })
  if (!t) throw new TitleError('NOT_FOUND', 'Title not found · المسمّى مش موجود', 404)
  if (v.baseRole !== t.baseRole && (await prisma.user.count({ where: { jobTitleId: id } })) > 0)
    throw new TitleError('HAS_PEOPLE', 'Move its people first, then change the base role · انقل الموظفين الأول وبعدين غيّر الدور الأساسي', 409)
  const out = await prisma.jobTitle.update({ where: { id }, data: { nameEn: v.nameEn, nameAr: v.nameAr, baseRole: v.baseRole, color: v.color ?? null, description: v.description ?? null, ...(v.isActive !== undefined && { isActive: v.isActive }) } })
  forgetPermissionContext(null)
  return out
}

/** Change some permissions: true / false = the title's own; null = back to the base role. Above-ADMIN is refused. */
export async function setTitlePermissions(id: string, changes: { resource: string; action: Act; allowed: boolean | null }[]) {
  const t = await prisma.jobTitle.findUnique({ where: { id } })
  if (!t) throw new TitleError('NOT_FOUND', 'Title not found · المسمّى مش موجود', 404)
  const known = new Set(allResources())
  const bad = changes.filter((c) => !known.has(c.resource) || (c.allowed === true && aboveAdmin(rolePermission, c.resource, c.action)))
  if (bad.length) throw new TitleError('ABOVE_ADMIN', `Not allowed for a title (more than an Admin): ${bad.map((b) => `${b.resource}:${b.action}`).join(', ')} · مينفعش للمسمّى (أكتر من الأدمن)`)
  await prisma.$transaction(async (tx) => {
    for (const c of changes) {
      const base = rolePermission(t.baseRole, c.resource, c.action)
      // same as the base role → no row needed
      if (c.allowed === null || c.allowed === base) await tx.jobTitlePermission.deleteMany({ where: { jobTitleId: id, resource: c.resource, action: c.action } })
      else await tx.jobTitlePermission.upsert({ where: { jobTitleId_resource_action: { jobTitleId: id, resource: c.resource, action: c.action } }, create: { jobTitleId: id, resource: c.resource, action: c.action, allowed: c.allowed }, update: { allowed: c.allowed } })
    }
  })
  forgetPermissionContext(null)
  return titleDetail(id)
}

/** Delete only when nobody ever had it; otherwise close it (history stays). */
export async function removeTitle(id: string) {
  const used = await prisma.user.count({ where: { jobTitleId: id } })
  if (used) {
    const active = await prisma.user.count({ where: { jobTitleId: id, isActive: true } })
    if (active) throw new TitleError('HAS_PEOPLE', `${active} staff still have it — move them first · لسه ${active} موظف عليه — انقلهم الأول`, 409)
    await prisma.jobTitle.update({ where: { id }, data: { isActive: false } })
    forgetPermissionContext(null)
    return { closed: true }
  }
  await prisma.jobTitle.delete({ where: { id } })
  return { deleted: true }
}

/** Put a person on a title (or none). The person's role must be the title's base role. */
export async function assignTitle(userId: string, titleId: string | null) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true } })
  if (!u) throw new TitleError('NOT_FOUND', 'User not found · المستخدم مش موجود', 404)
  if (titleId) {
    const t = await prisma.jobTitle.findUnique({ where: { id: titleId } })
    if (!t || !t.isActive) throw new TitleError('NOT_FOUND', 'Title not found or closed · المسمّى مش موجود أو مقفول', 404)
    if (t.baseRole !== u.role) throw new TitleError('WRONG_ROLE', `This title is for ${t.baseRole} accounts · المسمّى ده لحسابات ${t.baseRole}`, 409)
  }
  await prisma.user.update({ where: { id: userId }, data: { jobTitleId: titleId } })
  forgetPermissionContext(userId)
  return { userId, titleId }
}

/** Titles of many people at once (for lists). */
export async function titlesOf(userIds: string[]) {
  if (!userIds.length) return new Map<string, { id: string; nameEn: string; nameAr: string; color: string | null }>()
  const us = await prisma.user.findMany({ where: { id: { in: userIds }, jobTitleId: { not: null } }, select: { id: true, jobTitleId: true } })
  const ts = await prisma.jobTitle.findMany({ where: { id: { in: [...new Set(us.map((u) => u.jobTitleId!))] } }, select: { id: true, nameEn: true, nameAr: true, color: true } })
  return new Map(us.map((u) => [u.id, ts.find((t) => t.id === u.jobTitleId)!]).filter(([, t]) => t) as [string, { id: string; nameEn: string; nameAr: string; color: string | null }][])
}
