/**
 * Staff overhaul piece أ (owner 4/12) — one «Staff» page for every staff role (server). Pure rules: ./rules.ts.
 * Who: users:read sees the list (inside their places, like /api/users); account_management:update acts.
 * S309 direct manager (User.managerUserId), S307 end of service (one button: stop, sign out, end temporary grants,
 * hand open tasks / CRM / groups to a chosen person — history stays).
 */
import { keepLeavingRules } from '@/lib/teachers/leaving-rule'
import { tellInstructors } from '@/lib/groups/instructor-changed'
import { accountName } from '@/lib/staff/account-name'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { onLeaveOn } from '@/lib/leaves/engine'
import { checkPermission, DEFAULT_PERMISSION_MATRIX, rolePagePermission } from '@/lib/rbac'
import { notifyUsers } from '@/lib/notifications/events'
import { duePlans, inHands, plannedEnd, releaseCovers, savePlannedEnd } from './leaving'
import { forgetPermissionContext } from '@/lib/permission-context'
import { requestPlaces, canSeeUser, type Who } from '@/lib/places/server'
import { userWhere } from '@/lib/places/rules'
import { allResources } from '@/lib/job-titles/engine'
import { ACTIONS } from '@/lib/job-titles/rules'
import { RESOURCE_META } from '@/lib/admin/permission-labels'
import { explain, managerProblem, matches, staffStatus, STAFF_ROLES, type EndService, type Layers } from './rules'

export class StaffError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const PROFILE = { select: { firstName: true, lastName: true, campusId: true, campus: { select: { id: true, name: true } } } }
const userSelect = {
  id: true, email: true, role: true, isActive: true, lastLogin: true, totpEnabledAt: true, jobTitleId: true, managerUserId: true,
  allLocations: true, profilePictureUrl: true, createdAt: true, displayName: true,
  admin: PROFILE, branchManager: PROFILE, secretary: PROFILE, marketingStaff: PROFILE, accountant: PROFILE,
  teacher: { select: { id: true, firstName: true, lastName: true, campusId: true, phoneNumber: true, campus: { select: { id: true, name: true } } } },
} as const

type Row = Awaited<ReturnType<typeof loadUsers>>[number]
async function loadUsers(where: Record<string, unknown>) {
  return prisma.user.findMany({ where, select: userSelect, orderBy: [{ isActive: 'desc' }, { createdAt: 'desc' }], take: 1000 })
}
const profileOf = (u: Row) => u.admin ?? u.branchManager ?? u.secretary ?? u.marketingStaff ?? u.accountant ?? u.teacher ?? null
const nameOf = (u: Row) => { const p = profileOf(u); return p ? `${p.firstName} ${p.lastName}`.trim() : accountName(u) }

const onLeaveToday = (ids: string[]) => onLeaveOn(ids)

export async function staffList(user: Who & { role: string }, f: { q?: string; role?: string; titleId?: string; campusId?: string; status?: string }) {
  const roles = user.role === 'SUPER_ADMIN' ? [...STAFF_ROLES] : STAFF_ROLES.filter((r) => r !== 'SUPER_ADMIN')
  const where = { AND: [{ role: { in: f.role && (roles as string[]).includes(f.role) ? [f.role] : roles } }, userWhere(await requestPlaces(user), user.id), ...(f.titleId ? [{ jobTitleId: f.titleId }] : [])] }
  const users = await loadUsers(where as never)
  const ids = users.map((u) => u.id)
  const [titles, extra, grants, leave] = await Promise.all([
    prisma.jobTitle.findMany({ select: { id: true, nameEn: true, nameAr: true, color: true } }),
    prisma.userPlaceAccess.findMany({ where: { userId: { in: ids } }, select: { userId: true, campusId: true } }),
    prisma.temporaryGrant.findMany({ where: { userId: { in: ids }, revokedAt: null, startsAt: { lte: new Date() }, endsAt: { gt: new Date() } }, select: { userId: true } }),
    onLeaveToday(ids),
  ])
  const campuses = new Map((await prisma.campus.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const byId = new Map(users.map((u) => [u.id, u]))
  const rows = users.map((u) => {
    const p = profileOf(u)
    const title = titles.find((t) => t.id === u.jobTitleId) ?? null
    const places = [...new Set([p?.campusId, ...extra.filter((e) => e.userId === u.id).map((e) => e.campusId)].filter(Boolean) as string[])]
    const manager = u.managerUserId ? byId.get(u.managerUserId) : null
    return {
      id: u.id, name: nameOf(u), email: u.email, role: u.role, title, photo: u.profilePictureUrl,
      status: staffStatus(u.isActive, leave.has(u.id)), lastLogin: u.lastLogin, twoStep: !!u.totpEnabledAt,
      allPlaces: u.allLocations, places: places.map((id) => ({ id, name: campuses.get(id) ?? id })),
      temporaryGrants: grants.filter((g) => g.userId === u.id).length,
      manager: manager ? { id: manager.id, name: nameOf(manager) } : u.managerUserId ? { id: u.managerUserId, name: '' } : null,
      teacherId: u.teacher?.id ?? null, phone: u.teacher?.phoneNumber ?? null,
    }
  })
  return rows.filter((r) =>
    (!f.status || f.status === 'ALL' ? true : r.status === f.status) &&
    (!f.campusId || r.allPlaces || r.places.some((p) => p.id === f.campusId)) &&
    matches(f.q, [r.name, r.email, r.phone, r.title?.nameAr, r.title?.nameEn]))
}

/** Every permission of one person and where it comes from (same order as checkPermission). */
export async function effectivePermissions(userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: userSelect })
  if (!u) return null
  const p = profileOf(u)
  const now = new Date()
  const [own, grants, title, place] = await Promise.all([
    prisma.userPermissionOverride.findMany({ where: { userId }, select: { resource: true, action: true, allowed: true } }),
    prisma.temporaryGrant.findMany({ where: { userId, revokedAt: null, startsAt: { lte: now }, endsAt: { gt: now } }, select: { resource: true, actions: true, endsAt: true } }),
    u.jobTitleId ? prisma.jobTitle.findUnique({ where: { id: u.jobTitleId }, select: { isActive: true, baseRole: true, nameAr: true, nameEn: true, permissions: { select: { resource: true, action: true, allowed: true } } } }) : null,
    p?.campusId ? prisma.locationPermissionOverride.findMany({ where: { campusId: p.campusId, role: { in: [u.role, 'ALL'] } }, select: { role: true, resource: true, action: true, allowed: true } }) : [],
  ])
  const placeMap = new Map<string, boolean>()
  for (const r of place.filter((x) => x.role === 'ALL')) placeMap.set(`${r.resource}:${r.action}`, r.allowed)
  for (const r of place.filter((x) => x.role !== 'ALL')) placeMap.set(`${r.resource}:${r.action}`, r.allowed)
  const temporary = new Set<string>()
  for (const g of grants) for (const a of Array.isArray(g.actions) ? (g.actions as string[]) : []) temporary.add(`${g.resource}:${a}`)
  const titleOn = title && title.isActive && title.baseRole === u.role
  const matrix = (DEFAULT_PERMISSION_MATRIX as Record<string, Record<string, string[]>>)[u.role] ?? {}
  const layers: Layers = {
    role: u.role, temporary,
    person: new Map(own.map((o) => [`${o.resource}:${o.action}`, o.allowed])),
    place: placeMap,
    title: titleOn ? new Map(title!.permissions.map((r) => [`${r.resource}:${r.action}`, r.allowed])) : null,
    rolePage: (r, a) => rolePagePermission(u.role, r, a),
    code: (r, a) => (matrix[r] ?? []).includes(a),
  }
  const table = allResources().map((resource) => ({
    resource, category: RESOURCE_META[resource]?.category ?? 'Other',
    actions: ACTIONS.map((action) => ({ action, ...explain(layers, resource, action) })),
  })).filter((r) => r.actions.some((a) => a.allowed || a.from !== 'CODE'))
  return { role: u.role, title: titleOn ? { nameAr: title!.nameAr, nameEn: title!.nameEn } : null, titleIgnored: !!title && !titleOn, temporaryEnds: grants.map((g) => ({ resource: g.resource, endsAt: g.endsAt })), table }
}

/** One staff member: details + effective permissions + the last activity. */
export async function staffProfile(viewer: Who, userId: string) {
  if (!(await canSeeUser(viewer, userId))) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  const list = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  if (!list || !(STAFF_ROLES as readonly string[]).includes(list.role)) throw new StaffError('NOT_FOUND', 'Not a staff account · مش حساب موظف', 404)
  if (list.role === 'SUPER_ADMIN' && viewer.role !== 'SUPER_ADMIN') throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  const u = (await loadUsers({ id: userId }))[0]
  const [perms, activity, reports, title] = await Promise.all([
    effectivePermissions(userId),
    prisma.auditLog.findMany({ where: { userId }, orderBy: { timestamp: 'desc' }, take: 30, select: { id: true, action: true, entityType: true, timestamp: true } }),
    prisma.user.findMany({ where: { managerUserId: userId, isActive: true }, select: userSelect }),
    u.jobTitleId ? prisma.jobTitle.findUnique({ where: { id: u.jobTitleId }, select: { id: true, nameEn: true, nameAr: true, color: true, isActive: true } }) : null,
  ])
  const manager = u.managerUserId ? (await loadUsers({ id: u.managerUserId }))[0] : null
  const extra = await prisma.userPlaceAccess.findMany({ where: { userId }, select: { campusId: true } })
  const p = profileOf(u)
  const campuses = new Map((await prisma.campus.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const leave = await onLeaveToday([userId])
  const [openTasks, crmOwned, groups, hands, planned] = await Promise.all([
    prisma.workTask.count({ where: { assigneeId: userId, status: { not: 'DONE' } } }),
    prisma.crmContact.count({ where: { ownerId: userId } }),
    u.teacher ? prisma.subjectOffering.count({ where: { teacherId: u.teacher.id, classSection: { status: 'ACTIVE' } } }) : 0,
    inHands(userId, u.teacher?.id ?? null),
    plannedEnd(userId),
  ])
  return {
    id: u.id, name: nameOf(u), email: u.email, role: u.role, photo: u.profilePictureUrl, createdAt: u.createdAt,
    status: staffStatus(u.isActive, leave.has(u.id)), lastLogin: u.lastLogin, twoStep: !!u.totpEnabledAt,
    title, manager: manager ? { id: manager.id, name: nameOf(manager) } : null,
    reports: reports.map((r) => ({ id: r.id, name: nameOf(r), role: r.role })),
    primaryPlace: p?.campusId ? { id: p.campusId, name: campuses.get(p.campusId) ?? p.campusId } : null,
    extraPlaces: extra.map((e) => ({ id: e.campusId, name: campuses.get(e.campusId) ?? e.campusId })), allPlaces: u.allLocations,
    teacherId: u.teacher?.id ?? null, handover: { openTasks, crmOwned, groups }, inHands: { ...hands, slips: checkPermission(viewer.role as never, 'salaries', 'read') ? hands.slips : hands.slips.map((s) => ({ ...s, net: null })) },
    lastDay: planned && u.isActive ? { day: planned.lastDay, reason: planned.reason } : null,
    permissions: perms, activity,
  }
}

/** Activate / stop an account (stopping signs it out at once, like changing a password). */
export async function setActive(viewer: Who, userId: string, active: boolean) {
  await guardTarget(viewer, userId)
  await prisma.user.update({ where: { id: userId }, data: { isActive: active, ...(active ? {} : { sessionsRevokedAt: new Date() }) } })
  await prisma.teacher.updateMany({ where: { userId }, data: { isActive: active } }) // S2560: a stopped instructor still looked free, his groups still looked staffed
  if (!active) await releaseCovers(userId)
  forgetPermissionContext(userId)
  return { userId, active }
}

export async function signOutEverywhere(viewer: Who, userId: string) {
  await guardTarget(viewer, userId)
  await prisma.user.update({ where: { id: userId }, data: { sessionsRevokedAt: new Date() } })
  return { userId, signedOut: true }
}

/** S309: set the direct manager (null = none). */
export async function setManager(viewer: Who, userId: string, managerId: string | null) {
  await guardTarget(viewer, userId)
  if (managerId) {
    const m = await prisma.user.findUnique({ where: { id: managerId }, select: { isActive: true, role: true } })
    if (!m || !m.isActive || !(STAFF_ROLES as readonly string[]).includes(m.role)) throw new StaffError('BAD_MANAGER', 'The manager must be an active staff member · المدير لازم يكون موظف شغّال')
    const all = await prisma.user.findMany({ where: { managerUserId: { not: null } }, select: { id: true, managerUserId: true } })
    const problem = managerProblem(userId, managerId, new Map(all.map((x) => [x.id, x.managerUserId])))
    if (problem) throw new StaffError(problem === 'SELF' ? 'SELF' : 'LOOP', problem === 'SELF' ? 'A person cannot manage himself · مينفعش يبقى مدير نفسه' : 'That makes a circle of managers · كده المديرين هيلفّوا على بعض')
  }
  await prisma.user.update({ where: { id: userId }, data: { managerUserId: managerId } })
  return { userId, managerId }
}

/** The direct manager of a person (S309: escalations / approvals go there first), or null. */
export async function directManagerOf(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { managerUserId: true } })
  if (!u?.managerUserId) return null
  const m = await prisma.user.findUnique({ where: { id: u.managerUserId }, select: { isActive: true } })
  return m?.isActive ? u.managerUserId : null
}

/** S307 end of service — one button. Nothing is deleted; the history stays with the person. */
export async function endService(viewer: Who, userId: string, v: EndService) {
  await guardTarget(viewer, userId)
  if (v.lastDay && v.lastDay >= cairoToday()) return planEnd(viewer, userId, v)
  let handTeacherId: string | null = null
  if (v.handTo) {
    if (v.handTo === userId) throw new StaffError('SELF', 'Pick someone else · اختار حد تاني')
    const h = await prisma.user.findUnique({ where: { id: v.handTo }, select: { isActive: true, role: true, teacher: { select: { id: true } } } })
    if (!h || !h.isActive || !(STAFF_ROLES as readonly string[]).includes(h.role)) throw new StaffError('BAD_HANDOVER', 'Hand over to an active staff member · سلّم لموظف شغّال')
    if (!(await canSeeUser(viewer, v.handTo))) throw new StaffError('BAD_HANDOVER', 'Hand over to someone in your places · سلّم لحد في أماكنك')
    handTeacherId = h.teacher?.id ?? null
  }
  const me = await prisma.user.findUnique({ where: { id: userId }, select: { teacher: { select: { id: true } } } })
  const now = new Date()
  const picked = me?.teacher ? (v.groups ?? []).filter((x): x is { groupId: string; teacherId: string } => !!x.teacherId) : []
  const moved = !v.groups && v.handTo && v.moveGroups && me?.teacher && handTeacherId
    ? (await prisma.subjectOffering.findMany({ where: { teacherId: me.teacher.id, classSection: { status: 'ACTIVE' } }, select: { classSectionId: true }, distinct: ['classSectionId'] })).map((o) => o.classSectionId) : []
  if (me?.teacher) await reviewHandover(viewer, userId, me.teacher.id, picked.length ? picked : moved.map((groupId) => ({ groupId, teacherId: handTeacherId! })), !!v.goAhead)
  const out = await prisma.$transaction(async (tx) => {
    await tx.user.update({ where: { id: userId }, data: { isActive: false, sessionsRevokedAt: now } })
    await tx.teacher.updateMany({ where: { userId }, data: { isActive: false } }) // S2560
    const grants = await tx.temporaryGrant.updateMany({ where: { userId, revokedAt: null, endsAt: { gt: now } }, data: { revokedAt: now } })
    let tasks = 0, crm = 0, crmTasks = 0, groups = 0
    if (v.handTo) {
      if (v.moveTasks) tasks = (await tx.workTask.updateMany({ where: { assigneeId: userId, status: { not: 'DONE' } }, data: { assigneeId: v.handTo } })).count
      if (v.moveCrm) {
        crm = (await tx.crmContact.updateMany({ where: { ownerId: userId }, data: { ownerId: v.handTo } })).count
        crmTasks = (await tx.crmTask.updateMany({ where: { assignedToId: userId, doneAt: null }, data: { assignedToId: v.handTo } })).count
      }
      if (!v.groups && v.moveGroups && me?.teacher && handTeacherId) {
        const his = { teacherId: me.teacher.id, classSection: { status: 'ACTIVE' as const } }
        await keepLeavingRules(tx, his, handTeacherId, viewer.id)
        groups = (await tx.subjectOffering.updateMany({ where: his, data: { teacherId: handTeacherId } })).count
      }
    }
    for (const x of picked) {
      const one = { teacherId: me!.teacher!.id, classSectionId: x.groupId, classSection: { status: 'ACTIVE' as const } }
      await keepLeavingRules(tx, one, x.teacherId, viewer.id)
      if ((await tx.subjectOffering.updateMany({ where: one, data: { teacherId: x.teacherId } })).count) groups++
    }
    // people who reported to him now report to his own manager (or nobody)
    const mine = await tx.user.findUnique({ where: { id: userId }, select: { managerUserId: true } })
    await tx.user.updateMany({ where: { managerUserId: userId }, data: { managerUserId: mine?.managerUserId ?? null } })
    return { tasks, crm, crmTasks, groups, grants: grants.count }
  })
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'END_OF_SERVICE', entityType: 'User', entityId: userId, changes: { reason: v.reason, handTo: v.handTo, ...out } } }).catch(() => undefined)
  forgetPermissionContext(userId)
  for (const x of picked) await tellInstructors(x.groupId, null, x.teacherId, viewer.id, true)
  for (const g of moved) await tellInstructors(g, null, handTeacherId, viewer.id, true) // S2582: the one who takes the groups hears which and when
  const covers = await releaseCovers(userId)
  await savePlannedEnd(userId, null, viewer.id)
  const { endDealsOf } = await import('@/lib/payroll/engine')
  await endDealsOf(userId, v.lastDay ?? cairoToday()) // S2680: his pay stops on the last day
  const held = await inHands(userId, me?.teacher?.id ?? null)
  return { userId, ...out, covers, held: { kits: held.kits.length, slips: held.slips.length } } // counts only: whoever stops accounts may not see salaries
}

/** S2523: every clash is shown first; pressing again with «go ahead» is written in the log. */
async function reviewHandover(viewer: Who, userId: string, teacherId: string, list: { groupId?: string; teacherId?: string | null }[], goAhead: boolean) {
  if (!list.some((x) => x.teacherId)) return
  const problems = await (await import('./handover')).checkHandover(viewer, teacherId, list as { groupId: string; teacherId: string | null }[])
  if (!problems.length) return
  if (!goAhead) throw new StaffError('CLASH_ASK', `${problems.map((x) => x.en).join(' | ')} · ${problems.map((x) => x.ar).join(' | ')}`, 409)
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'CLASH_ACCEPTED', entityType: 'User', entityId: userId, changes: { handover: problems.map((x) => x.en) } } }).catch(() => undefined)
}

/** S2678: the last working day is known in advance — write it; everything else happens by itself the morning after. */
async function planEnd(viewer: Who, userId: string, v: EndService) {
  const lastDay = v.lastDay!
  if (lastDay > new Date(Date.parse(`${cairoToday()}T00:00:00Z`) + 366 * 86_400_000).toISOString().slice(0, 10)) throw new StaffError('BAD_DATE', 'At most a year ahead · لحد سنة قدام')
  if (v.handTo) {
    const h = await prisma.user.findUnique({ where: { id: v.handTo }, select: { isActive: true, role: true } })
    if (v.handTo === userId || !h?.isActive || !(STAFF_ROLES as readonly string[]).includes(h.role) || !(await canSeeUser(viewer, v.handTo))) throw new StaffError('BAD_HANDOVER', 'Hand over to an active staff member · سلّم لموظف شغّال')
  }
  const t = await prisma.teacher.findUnique({ where: { userId }, select: { id: true } })
  if (t && v.groups?.length) await reviewHandover(viewer, userId, t.id, v.groups, !!v.goAhead)
  await savePlannedEnd(userId, { reason: v.reason, handTo: v.handTo, moveTasks: v.moveTasks, moveCrm: v.moveCrm, moveGroups: v.moveGroups, groups: v.groups ?? null, lastDay, byId: viewer.id, at: new Date().toISOString() }, viewer.id)
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'LAST_DAY_SET', entityType: 'User', entityId: userId, changes: { lastDay, reason: v.reason, handTo: v.handTo } } }).catch(() => undefined)
  return { userId, planned: lastDay, tasks: 0, crm: 0, crmTasks: 0, groups: 0, grants: 0, covers: 0 }
}

/** They stay after all. */
export async function cancelPlannedEnd(viewer: Who, userId: string) {
  await guardTarget(viewer, userId)
  if (!(await plannedEnd(userId))) throw new StaffError('NOT_FOUND', 'No last day is written · مفيش آخر يوم مكتوب', 404)
  await savePlannedEnd(userId, null, viewer.id)
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'LAST_DAY_CANCELLED', entityType: 'User', entityId: userId, changes: {} } }).catch(() => undefined)
  return { userId, planned: null }
}

/** The day came: a group that closed, moved, or whose new instructor stopped meanwhile is left for «we need an instructor». */
async function stillHis(userId: string, list: { groupId?: string; teacherId?: string | null }[]): Promise<EndService['groups']> {
  const [mine, ok] = await Promise.all([
    prisma.subjectOffering.findMany({ where: { teacher: { userId }, classSection: { status: 'ACTIVE' }, classSectionId: { in: list.map((x) => x.groupId) } }, select: { classSectionId: true } }),
    prisma.teacher.findMany({ where: { id: { in: list.map((x) => x.teacherId ?? '') }, isActive: true }, select: { id: true } }),
  ])
  return list.filter((x) => x.teacherId && mine.some((m) => m.classSectionId === x.groupId) && ok.some((t) => t.id === x.teacherId)) as { groupId: string; teacherId: string }[]
}

/** Daily: end the service of everybody whose last day is over, and tell the management what is still in their hands. */
export async function lastDaysDailyJob() {
  const bosses = (await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN'] } }, select: { id: true } })).map((u) => u.id)
  let ended = 0, failed = 0
  for (const [userId, plan] of await duePlans()) {
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { isActive: true, email: true, displayName: true } })
    if (!u?.isActive) { await savePlannedEnd(userId, null, plan.byId); continue } // already stopped by hand
    const who = accountName(u)
    // allowed when it was written; the receiver may have left since → nothing is moved, the management is told
    const receiver = plan.handTo ? await prisma.user.findUnique({ where: { id: plan.handTo }, select: { isActive: true } }) : null
    const v: EndService = { reason: plan.reason, handTo: receiver?.isActive ? plan.handTo : null, moveTasks: plan.moveTasks, moveCrm: plan.moveCrm, moveGroups: plan.moveGroups, groups: plan.groups ? await stillHis(userId, plan.groups) : null, goAhead: true }
    try {
      const r = await endService({ id: plan.byId, role: 'SUPER_ADMIN' } as Who, userId, v)
      await (await import('@/lib/payroll/engine')).endDealsOf(userId, plan.lastDay)
      ended++
      const h = 'held' in r ? r.held : null
      const lost = !!plan.handTo && !receiver?.isActive
      await notifyUsers(bosses, 'STAFF_FILE', {
        title: 'Service ended', titleAr: 'خدمة موظف انتهت', relatedId: userId,
        message: `${who}: ${plan.lastDay}. Kits: ${h?.kits ?? 0}, unpaid slips: ${h?.slips ?? 0}.${lost ? ' The person to take over has left: hand the work to someone.' : ''}`,
        messageAr: `${who}: آخر يوم ${plan.lastDay}. كيتات معاه: ${h?.kits ?? 0}، قسايم لسه: ${h?.slips ?? 0}.${lost ? ' اللي كان هيستلم ساب الشغل: سلّم شغله لحد.' : ''}`,
      })
    } catch (e) {
      failed++
      console.error('[LAST_DAY]', userId, e)
      await notifyUsers(bosses, 'STAFF_FILE', { title: 'A last day was not carried out', titleAr: 'آخر يوم لموظف ما اتنفذش', relatedId: userId, message: `${who}: stop the account from the staff page.`, messageAr: `${who}: وقّف حسابه من صفحة الموظف.` })
    }
  }
  return { ended, failed }
}

/** A target must be a staff account inside the viewer's places; only a Super Admin acts on a Super Admin; never yourself. */
/** For the other staff engines: the same rule. */
export const staffTarget = (viewer: Who, userId: string) => guardTarget(viewer, userId)
async function guardTarget(viewer: Who, userId: string) {
  if (userId === viewer.id) throw new StaffError('SELF', 'Not on your own account · مش على حسابك انت')
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  if (!u || !(STAFF_ROLES as readonly string[]).includes(u.role)) throw new StaffError('NOT_FOUND', 'Not a staff account · مش حساب موظف', 404)
  if (u.role === 'SUPER_ADMIN' && viewer.role !== 'SUPER_ADMIN') throw new StaffError('FORBIDDEN', 'Only a Super Admin · للسوبر أدمن بس', 403)
  if (u.role === 'ADMIN' && viewer.role !== 'SUPER_ADMIN' && viewer.role !== 'ADMIN' && userId !== viewer.id) throw new StaffError('FORBIDDEN', 'Only the management · للإدارة بس', 403)
  if (!(await canSeeUser(viewer, userId))) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
}
