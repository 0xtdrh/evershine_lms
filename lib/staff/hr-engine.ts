/**
 * Staff overhaul extras (owner 4/12) — server. Pure rules: ./hr-rules.ts.
 * S310 staff file (+ private papers kept in our database), S306 onboarding (first-week tasks + a follow-up task for the
 * manager), S308 access review every 3 months (sensitive exceptions, running temporary grants, risky titles, unused accounts;
 * each removable with one click). Who: account_management:update inside your places (Super Admin everything).
 */
import { accountName } from '@/lib/staff/account-name'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { forgetPermissionContext } from '@/lib/permission-context'
import { notifyUsers } from '@/lib/notifications/events'
import { canSeeUser, type Who } from '@/lib/places/server'
import { isRisky, riskyExtras } from '@/lib/job-titles/rules'
import { rolePermission } from '@/lib/rbac'
import { directManagerOf, StaffError } from './engine'
import { STAFF_ROLES } from './rules'
import { bytesMatchType, DOC_KINDS, DOC_MAX_BYTES, DOC_TYPES, fileAlerts, firstWeekTasks, onboardingSteps, reviewDue, unused, type StaffFileInput } from './hr-rules'

const addDays = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10)

async function guard(viewer: Who, userId: string) {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true } })
  if (!u || !(STAFF_ROLES as readonly string[]).includes(u.role)) throw new StaffError('NOT_FOUND', 'Not a staff account · مش حساب موظف', 404)
  if (u.role === 'SUPER_ADMIN' && viewer.role !== 'SUPER_ADMIN') throw new StaffError('FORBIDDEN', 'Only a Super Admin · للسوبر أدمن بس', 403)
  if (u.role === 'ADMIN' && viewer.role !== 'SUPER_ADMIN' && viewer.role !== 'ADMIN' && userId !== viewer.id) throw new StaffError('FORBIDDEN', 'Only the management · للإدارة بس', 403)
  if (!(await canSeeUser(viewer, userId))) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  return u
}

// ── S310 staff file ─────────────────────────────────────────────────────────────────────────────────────────
export async function staffFile(viewer: Who, userId: string) {
  await guard(viewer, userId)
  const [f, docs] = await Promise.all([
    prisma.staffFile.findUnique({ where: { userId } }),
    prisma.staffDocument.findMany({ where: { userId }, select: { id: true, kind: true, fileName: true, mime: true, size: true, createdAt: true }, orderBy: { createdAt: 'desc' } }),
  ])
  const today = cairoToday()
  return { file: f, documents: docs, alerts: f ? fileAlerts({ contractEnd: f.contractEnd, probationEnd: f.probationEnd }, today, 30, 7) : [] }
}

export async function saveStaffFile(viewer: Who, userId: string, v: StaffFileInput) {
  await guard(viewer, userId)
  const data = {
    hireDate: v.hireDate ?? null, contractType: v.contractType ?? null, contractStart: v.contractStart ?? null, contractEnd: v.contractEnd ?? null,
    probationEnd: v.probationEnd ?? null, jobDescription: v.jobDescription ?? null, notes: v.notes ?? null,
    ...(v.leaveDays !== undefined && { leaveDays: v.leaveDays }),
  }
  return prisma.staffFile.upsert({ where: { userId }, create: { userId, ...data }, update: data })
}

export async function addDocument(viewer: Who, userId: string, d: { kind: string; fileName: string; mime: string; bytes: Buffer }) {
  await guard(viewer, userId)
  if (!(DOC_KINDS as readonly string[]).includes(d.kind)) throw new StaffError('BAD_KIND', 'Unknown paper kind · نوع ورقة مش معروف')
  if (!DOC_TYPES.includes(d.mime)) throw new StaffError('BAD_TYPE', 'Only a photo (JPG / PNG / WEBP) or a PDF · صورة أو PDF بس')
  if (!d.bytes.length || d.bytes.length > DOC_MAX_BYTES) throw new StaffError('TOO_BIG', 'The file must be under 3 MB · الملف لازم يكون أقل من 3 ميجا')
  if (!bytesMatchType(d.mime, d.bytes)) throw new StaffError('BAD_TYPE', 'The file is not really a photo or a PDF · الملف مش صورة أو PDF فعلاً')
  const doc = await prisma.staffDocument.create({ data: { userId, kind: d.kind, fileName: d.fileName.slice(0, 200), mime: d.mime, size: d.bytes.length, data: d.bytes, uploadedById: viewer.id }, select: { id: true } })
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'CREATE', entityType: 'StaffDocument', entityId: doc.id, changes: { staff: userId, kind: d.kind, fileName: d.fileName } } }).catch(() => undefined)
  return doc
}

export async function readDocument(viewer: Who, userId: string, docId: string) {
  await guard(viewer, userId)
  const doc = await prisma.staffDocument.findFirst({ where: { id: docId, userId } })
  if (!doc) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'READ', entityType: 'StaffDocument', entityId: doc.id, changes: { staff: userId, kind: doc.kind } } }).catch(() => undefined)
  return doc
}

export async function removeDocument(viewer: Who, userId: string, docId: string) {
  await guard(viewer, userId)
  const n = await prisma.staffDocument.deleteMany({ where: { id: docId, userId } })
  await prisma.auditLog.create({ data: { userId: viewer.id, action: 'DELETE', entityType: 'StaffDocument', entityId: docId, changes: { staff: userId } } }).catch(() => undefined)
  return { deleted: n.count }
}

/** Daily: contract ending in 30 days / ended / probation ending in 7 days → Super Admins + Admins + the direct manager, once. */
export async function staffFileDailyJob() {
  const today = cairoToday()
  const files = await prisma.staffFile.findMany({ where: { OR: [{ contractEnd: { gte: addDays(today, -7), lte: addDays(today, 30) } }, { probationEnd: { gte: today, lte: addDays(today, 7) } }] } })
  if (!files.length) return { sent: 0 }
  const bosses = (await prisma.user.findMany({ where: { isActive: true, role: { in: ['SUPER_ADMIN', 'ADMIN'] } }, select: { id: true } })).map((u) => u.id)
  let sent = 0
  for (const f of files) {
    const u = await prisma.user.findUnique({ where: { id: f.userId }, select: { email: true, isActive: true, displayName: true } })
    if (!u?.isActive) continue
    const alerted = Array.isArray(f.alerted) ? (f.alerted as string[]) : []
    const due = fileAlerts({ contractEnd: f.contractEnd, probationEnd: f.probationEnd, alerted }, today)
    if (!due.length) continue
    const manager = await directManagerOf(f.userId)
    const who = accountName(u)
    for (const a of due) {
      const [title, titleAr] = a.kind === 'PROBATION_ENDING' ? ['Probation ending', 'فترة الاختبار بتخلص'] : a.kind === 'CONTRACT_ENDED' ? ['Contract ended', 'العقد خلص'] : ['Contract ending', 'العقد قرّب يخلص']
      await notifyUsers([...bosses, manager], 'STAFF_FILE', {
        title, titleAr, relatedId: f.userId,
        message: `${who}: ${a.date}${a.days >= 0 ? ` (${a.days} days left)` : ''}. Decide: renew, confirm or end.`,
        messageAr: `${who}: ${a.date}${a.days >= 0 ? ` (فاضل ${arCount(a.days, AR_NOUN.day)})` : ''}. قرّر: تجديد أو تثبيت أو إنهاء.`,
      })
      sent++
    }
    await prisma.staffFile.update({ where: { userId: f.userId }, data: { alerted: [...alerted, ...due.map((a) => a.key)].slice(-20) } })
  }
  return { sent }
}

/** For today tasks: contracts ending within 30 days / probations within 7 (inside the viewer's places). */
export async function endingSoonCount(viewer: Who) {
  const today = cairoToday()
  const files = await prisma.staffFile.findMany({ where: { OR: [{ contractEnd: { gte: today, lte: addDays(today, 30) } }, { probationEnd: { gte: today, lte: addDays(today, 7) } }] }, select: { userId: true } })
  let n = 0
  for (const f of files) if (await canSeeUser(viewer, f.userId)) n++
  return n
}

// ── S306 onboarding ─────────────────────────────────────────────────────────────────────────────────────────
export async function onboardingOf(viewer: Who, userId: string) {
  await guard(viewer, userId)
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { role: true, jobTitleId: true, managerUserId: true, totpEnabledAt: true, lastLogin: true, mustChangePassword: true, allLocations: true, admin: { select: { campusId: true } }, branchManager: { select: { campusId: true } }, secretary: { select: { campusId: true } }, marketingStaff: { select: { campusId: true } }, accountant: { select: { campusId: true } }, teacher: { select: { campusId: true } } } })
  if (!u) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  const [f, tasks] = await Promise.all([
    prisma.staffFile.findUnique({ where: { userId }, select: { onboardingStartedAt: true, guideReadAt: true, onboardingDoneAt: true } }),
    prisma.workTask.findMany({ where: { sourceKey: { startsWith: `ONBOARD:${userId}:` }, assigneeId: userId }, select: { id: true, title: true, status: true, dueDate: true } }),
  ])
  const p = u.admin ?? u.branchManager ?? u.secretary ?? u.marketingStaff ?? u.accountant ?? u.teacher
  const s = onboardingSteps({
    hasTitle: !!u.jobTitleId, hasPlace: u.allLocations || !!p?.campusId, twoStep: !!u.totpEnabledAt, guideRead: !!f?.guideReadAt,
    changedPassword: !u.mustChangePassword, signedIn: !!u.lastLogin, hasManager: !!u.managerUserId,
    firstWeekTasks: tasks.length, firstWeekDone: tasks.filter((t) => t.status === 'DONE').length,
  })
  if (s.complete && f?.onboardingStartedAt && !f.onboardingDoneAt) await prisma.staffFile.update({ where: { userId }, data: { onboardingDoneAt: new Date() } })
  return { started: f?.onboardingStartedAt ?? null, doneAt: f?.onboardingDoneAt ?? null, ...s, tasks }
}

/** Start onboarding: first-week tasks for the person + «follow up» task for the manager (or the starter). Once. */
export async function startOnboarding(viewer: Who, userId: string) {
  const u = await guard(viewer, userId)
  const f = await prisma.staffFile.findUnique({ where: { userId } })
  if (f?.onboardingStartedAt) throw new StaffError('ALREADY', 'Onboarding already started · الاستلام بدأ قبل كده', 409)
  const today = cairoToday()
  const manager = (await directManagerOf(userId)) ?? viewer.id
  const person = await prisma.user.findUnique({ where: { id: userId }, select: { email: true, displayName: true } })
  const who = person?.displayName || person?.email || ''
  const list = firstWeekTasks(u.role)
  await prisma.$transaction(async (tx) => {
    for (const [i, t] of list.entries()) {
      await tx.workTask.create({ data: { title: t.ar, notes: t.en, assigneeId: userId, createdById: viewer.id, dueDate: addDays(today, t.day), priority: 'NORMAL', sourceKey: `ONBOARD:${userId}:${i}`, href: t.href ?? null } })
    }
    await tx.workTask.create({ data: { title: `تابع استلام ${who} (أول أسبوع)`, notes: `Follow up the first week of ${who}: /dashboard/staff/${userId}`, assigneeId: manager, createdById: viewer.id, dueDate: addDays(today, 7), priority: 'HIGH', sourceKey: `ONBOARD-MGR:${userId}`, href: `/dashboard/staff/${userId}` } })
    await tx.staffFile.upsert({ where: { userId }, create: { userId, onboardingStartedAt: new Date(), onboardingById: viewer.id, hireDate: today }, update: { onboardingStartedAt: new Date(), onboardingById: viewer.id } })
  })
  await notifyUsers([userId], 'STAFF_FILE', { title: 'Welcome to TechNova', titleAr: 'أهلاً بيك في TechNova', message: `Your first-week tasks are in «Tasks & Projects» (${list.length}).`, messageAr: `مهام أول أسبوع ليك في «المهام والمشاريع» (${list.length}).`, relatedId: userId })
  return onboardingOf(viewer, userId)
}

/** The person opened the user guide (S306 step). */
export async function markGuideRead(userId: string) {
  await prisma.staffFile.upsert({ where: { userId }, create: { userId, guideReadAt: new Date() }, update: { guideReadAt: new Date() } }).catch(() => undefined)
}

// ── S308 access review ─────────────────────────────────────────────────────────────────────────────────────
const REVIEW = 'staff.accessReview'
type ReviewState = { lastReviewAt: string | null; by: string | null }

export async function accessReview() {
  const now = new Date()
  const state = await getSetting<ReviewState>(REVIEW, { lastReviewAt: null, by: null })
  const [persons, grants, titles, places, staff] = await Promise.all([
    prisma.userPermissionOverride.findMany({ where: { allowed: true }, select: { id: true, userId: true, resource: true, action: true, createdAt: true } }),
    prisma.temporaryGrant.findMany({ where: { revokedAt: null, endsAt: { gt: now } }, select: { id: true, userId: true, resource: true, actions: true, endsAt: true, reason: true } }),
    prisma.jobTitle.findMany({ where: { isActive: true }, include: { permissions: { select: { resource: true, action: true, allowed: true } } } }),
    prisma.locationPermissionOverride.findMany({ where: { allowed: true }, select: { id: true, campusId: true, role: true, resource: true, action: true } }),
    prisma.user.findMany({ where: { isActive: true, role: { in: STAFF_ROLES.filter((r) => r !== 'SUPER_ADMIN') as never } }, select: { id: true, email: true, role: true, lastLogin: true, createdAt: true } }),
  ])
  const ids = [...new Set([...persons.map((p) => p.userId), ...grants.map((g) => g.userId)])]
  const users = new Map((await prisma.user.findMany({ where: { id: { in: ids } }, select: { id: true, email: true, role: true, isActive: true } })).map((u) => [u.id, u]))
  const campuses = new Map((await prisma.campus.findMany({ select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  const titlePeople = await prisma.user.groupBy({ by: ['jobTitleId'], where: { isActive: true, jobTitleId: { in: titles.map((t) => t.id) } }, _count: { _all: true } })
  const ninety = 90 * 86_400_000
  return {
    lastReviewAt: state.lastReviewAt, due: reviewDue(state.lastReviewAt, now),
    personal: persons.filter((p) => users.get(p.userId)?.isActive && !rolePermission(users.get(p.userId)!.role, p.resource, p.action))
      .map((p) => ({ id: p.id, userId: p.userId, email: users.get(p.userId)?.email ?? p.userId, role: users.get(p.userId)?.role ?? '', resource: p.resource, action: p.action, risky: isRisky(p.resource, p.action), old: now.getTime() - p.createdAt.getTime() >= ninety, since: p.createdAt })),
    temporary: grants.map((g) => ({ id: g.id, userId: g.userId, email: users.get(g.userId)?.email ?? g.userId, resource: g.resource, actions: g.actions as string[], endsAt: g.endsAt, reason: g.reason })),
    titles: titles.map((t) => ({ id: t.id, nameEn: t.nameEn, nameAr: t.nameAr, baseRole: t.baseRole, people: titlePeople.find((x) => x.jobTitleId === t.id)?._count._all ?? 0, risky: riskyExtras(new Map(t.permissions.map((p) => [`${p.resource}:${p.action}`, p.allowed])), rolePermission, t.baseRole) })).filter((t) => t.risky.length > 0),
    places: places.filter((p) => isRisky(p.resource, p.action)).map((p) => ({ id: p.id, campus: campuses.get(p.campusId) ?? p.campusId, role: p.role, resource: p.resource, action: p.action })),
    unusedAccounts: staff.filter((u) => unused(u.lastLogin, u.createdAt, now)).map((u) => ({ userId: u.id, email: u.email, role: u.role, lastLogin: u.lastLogin })),
  }
}

/** One click: remove a personal exception / end a temporary grant / remove a branch setting / stop an unused account. */
export async function reviewAct(actorId: string, kind: 'PERSONAL' | 'TEMPORARY' | 'PLACE' | 'ACCOUNT', id: string) {
  if (kind === 'PERSONAL') {
    const o = await prisma.userPermissionOverride.findUnique({ where: { id } })
    if (!o) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
    await prisma.userPermissionOverride.delete({ where: { id } })
    forgetPermissionContext(o.userId)
  } else if (kind === 'TEMPORARY') {
    const g = await prisma.temporaryGrant.findUnique({ where: { id } })
    if (!g) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
    await prisma.temporaryGrant.update({ where: { id }, data: { revokedAt: new Date() } })
    forgetPermissionContext(g.userId)
  } else if (kind === 'PLACE') {
    const n = await prisma.locationPermissionOverride.deleteMany({ where: { id } })
    if (!n.count) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
    forgetPermissionContext(null)
  } else {
    if (id === actorId) throw new StaffError('SELF', 'Not your own account · مش حسابك انت')
    const u = await prisma.user.findUnique({ where: { id }, select: { role: true } })
    if (!u || u.role === 'SUPER_ADMIN') throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
    await prisma.user.update({ where: { id }, data: { isActive: false, sessionsRevokedAt: new Date() } })
    await prisma.teacher.updateMany({ where: { userId: id }, data: { isActive: false } }) // S2679: like every other way to stop an account
    await (await import('./leaving')).releaseCovers(id)
    forgetPermissionContext(id)
  }
  return { kind, id, done: true }
}

export async function finishReview(actorId: string) {
  const v = { lastReviewAt: new Date().toISOString(), by: actorId }
  await setSetting(REVIEW, v, actorId)
  return v
}

/** Today task for Super Admins: the 3-monthly review is due. */
export async function reviewIsDue() {
  const s = await getSetting<ReviewState>(REVIEW, { lastReviewAt: null, by: null })
  return reviewDue(s.lastReviewAt, new Date())
}
