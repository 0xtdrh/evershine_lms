/**
 * M0 places & access — server side. Loads a person's places from the database (cached 30 s like the session guard) and
 * applies the header filter (cookie `tn_place`). Pure rules: lib/places/rules.ts. Use these helpers in every route
 * that lists or opens branch data instead of reading `session.user.campusId` directly.
 */

import { cookies } from 'next/headers'
import { onRightsChanged } from '@/lib/cache/rights-stamp'
import { prisma } from '@/lib/prisma'
import { getTeacherAccessSettings } from '@/lib/teachers/access-settings'
import { narrow, resolvePlaces, PORTAL_ROLES, type Places, allowsCampus, allowsGroup, TEACHER_STUDENT_STATUSES } from './rules'

export * from './rules'

const TTL = 30_000
const cache = new Map<string, { at: number; places: Places }>()
export const PLACE_COOKIE = 'tn_place'

export type Who = { id: string; role: string }

/** The places a person may see (no header filter). `fresh` = read them again, never from memory. */
export async function loadPlaces(user: Who, fresh = false): Promise<Places> {
  const key = `${user.id}:${user.role}`
  const hit = cache.get(key)
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.places
  const [u, extra, groups] = await Promise.all([
    prisma.user.findUnique({
      where: { id: user.id },
      select: {
        allLocations: true,
        admin: { select: { campusId: true } }, teacher: { select: { id: true, campusId: true } }, accountant: { select: { campusId: true } },
        branchManager: { select: { campusId: true } }, secretary: { select: { campusId: true } }, marketingStaff: { select: { campusId: true } },
      },
    }),
    prisma.userPlaceAccess.findMany({ where: { userId: user.id }, select: { campusId: true } }),
    prisma.userGroupAccess.findMany({ where: { userId: user.id }, select: { classSectionId: true } }),
  ])
  const primary = u?.admin?.campusId ?? u?.teacher?.campusId ?? u?.accountant?.campusId ?? u?.branchManager?.campusId ?? u?.secretary?.campusId ?? u?.marketingStaff?.campusId ?? null
  // instructors: the groups they teach or cover (owner 2026-10-24 — they see only these groups' students)
  let teacherGroups: string[] | undefined
  let allCampuses: string[] | undefined
  if (user.role === 'TEACHER') {
    const tid = u?.teacher?.id ?? '__none__'
    const days = (await getTeacherAccessSettings()).finishedGroupDays
    const [teaches, covers, campuses] = await Promise.all([
      // a finished group stays visible for N days (final marks, late homework, last report); then its students
      // disappear — if they go on with this instructor they are in his new group anyway (owner 2026-10-24)
      prisma.subjectOffering.findMany({ where: { teacherId: tid, classSection: { is: openOrRecent(days) } }, select: { classSectionId: true } }),
      prisma.substituteAssignment.findMany({ where: { substituteTeacherId: tid, status: { in: ['CONFIRMED', 'PENDING_SUBSTITUTE_APPROVAL'] }, classSection: { is: openOrRecent(days) } }, select: { classSectionId: true } }),
      u?.allLocations ? prisma.campus.findMany({ where: { isActive: true }, select: { id: true } }) : Promise.resolve([]),
    ])
    teacherGroups = [...teaches, ...covers].map((r) => r.classSectionId).filter((x): x is string => !!x)
    allCampuses = campuses.map((c) => c.id)
  }
  const mine = [primary, ...extra.map((e) => e.campusId)].filter((x): x is string => !!x)
  const places = resolvePlaces({ role: user.role, allLocations: !!u?.allLocations, primary, extra: [...extra.map((e) => e.campusId), ...(await leadPartnerPlaces(user, mine, !!u?.allLocations))], groups: groups.map((g) => g.classSectionId), teacherGroups, allCampuses })
  cache.set(key, { at: Date.now(), places })
  if (cache.size > 5000) cache.delete(cache.keys().next().value as string)
  return places
}

/**
 * S1006 (owner 15/12): the branch in charge of a partner (`Partner.leadCampusId`) and the person in charge
 * (`Partner.accountManagerId`) see that partner's places — no hand-given permission. Only for staff who are already
 * limited to some places (someone with every place gains nothing; an account with no place stays «every place»).
 * Instructors keep seeing only their own groups (their place list never opens students).
 */
async function leadPartnerPlaces(user: Who, mine: string[], allLocations: boolean): Promise<string[]> {
  if (allLocations || !mine.length || user.role === 'SUPER_ADMIN' || PORTAL_ROLES.includes(user.role)) return []
  const partners = await prisma.partner.findMany({
    where: { isActive: true, OR: [{ accountManagerId: user.id }, { leadCampusId: { in: mine } }] },
    select: { id: true },
  }).catch(() => [])
  if (!partners.length) return []
  return (await prisma.campus.findMany({ where: { partnerId: { in: partners.map((p) => p.id) } }, select: { id: true } })).map((c) => c.id)
}

/** A finished group stays visible to its instructor for N days (setting teachers.access.finishedGroupDays). */
const openOrRecent = (days: number) => ({ OR: [{ status: { not: 'COMPLETED' as const } }, { completedAt: null }, { completedAt: { gte: new Date(Date.now() - days * 86_400_000) } }] })

/** Drop every cached place (a setting that changes who sees what was saved). */
export function forgetAllPlaces() { cache.clear() }

export function forgetPlaces(userId: string) {
  for (const k of [...cache.keys()]) if (k.startsWith(`${userId}:`)) cache.delete(k)
}
onRightsChanged((who) => (who ? forgetPlaces(who) : forgetAllPlaces()))

async function selectedPlace(): Promise<string | null> {
  try { return (await cookies()).get(PLACE_COOKIE)?.value ?? null } catch { return null }
}

/**
 * The places for this request: the person's places, narrowed by an explicit `requested` campus (a filter in the page)
 * or else by the header filter. A request for a place the person may not see is ignored (they keep their own places);
 * use `allowsCampus` when you must refuse it.
 */
export async function requestPlaces(user: Who, requested?: string | null): Promise<Places> {
  const mine = await loadPlaces(user)
  if (requested) return narrow(mine, requested)
  return narrow(mine, await selectedPlace())
}

/**
 * P25 (25/12): a «no» never comes from memory. An instructor who was just given a group (and told so) got «not found» on it
 * for up to 30 s; the places are read once more before anybody is refused. A «yes» still costs nothing extra.
 */
async function maySee(user: Who, test: (p: Places) => Promise<boolean>): Promise<boolean> {
  const kept = cache.get(`${user.id}:${user.role}`)?.places
  const p = await loadPlaces(user)
  if (await test(p)) return true
  return p === kept && test(await loadPlaces(user, true))
}

/** May this person open this group? (its place, or a single group given to them) */
export const canSeeGroup = (user: Who, groupId: string): Promise<boolean> => maySee(user, async (p) => {
  if (p.all) return true
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { id: true, campusId: true } })
  // an instructor: decided from his own list (groups he teaches or covers, finished ones for N days: loadPlaces)
  return !!g && allowsGroup(p, g)
})

/** May this person open this student? (the student's place, or enrolled in one of their single groups) */
export const canSeeStudent = (user: Who, studentId: string): Promise<boolean> => maySee(user, async (p) => {
  if (p.onlyGroups) return p.onlyGroups.length > 0 && (await prisma.studentEnrollment.count({ where: { studentId, classSectionId: { in: p.onlyGroups }, status: { in: [...TEACHER_STUDENT_STATUSES] } } })) > 0
  if (p.all) return true
  const s = await prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true } })
  if (s && allowsCampus(p, s.campusId)) return true
  if (!p.groupIds.length) return false
  return (await prisma.studentEnrollment.count({ where: { studentId, classSectionId: { in: p.groupIds } } })) > 0
})

/** The places an instructor serves (primary + extra, or all). */
export async function teacherPlaces(teacherId: string): Promise<{ all: boolean; campusIds: string[] }> {
  const t = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { campusId: true, userId: true, user: { select: { allLocations: true } } } })
  if (!t) return { all: false, campusIds: [] }
  if (t.user?.allLocations) return { all: true, campusIds: [] }
  const extra = await prisma.userPlaceAccess.findMany({ where: { userId: t.userId }, select: { campusId: true } })
  return { all: false, campusIds: [...new Set([t.campusId, ...extra.map((e) => e.campusId)])] }
}

/** Prisma where for instructors who serve a place. */
/** Staff accounts (User rows) whose PRIMARY place is one of these campuses — any role profile, not only Admin
 *  (12/12: secretaries and branch managers have their own profile tables, so `admin: { campusId }` never found them). */
export function staffOfPlaceOptions(campusIds: string[]) {
  const c = { campusId: { in: campusIds } }
  return [{ admin: c }, { secretary: c }, { branchManager: c }, { accountant: c }, { marketingStaff: c }, { teacher: c }]
}

export function teachersOfPlaceWhere(campusId: string) {
  return { OR: [{ campusId }, { user: { allLocations: true } }, { user: { placeAccess: { some: { campusId } } } }] }
}

/** May this person open this invoice? (its group's place, or the student's place for an invoice without a group) */
export async function canSeeInvoice(user: Who, invoiceId: string): Promise<boolean> {
  const p = await loadPlaces(user)
  if (p.all) return true
  const inv = await prisma.feeInvoice.findUnique({ where: { id: invoiceId }, select: { classSectionId: true, studentId: true } })
  if (!inv) return false
  return inv.classSectionId ? canSeeGroup(user, inv.classSectionId) : canSeeStudent(user, inv.studentId)
}

/** Ids of the students this person may see (null = every student). For tables without a student relation. */
export async function visibleStudentIds(p: Places): Promise<string[] | null> {
  if (p.all) return null
  const { studentWhere } = await import('./rules')
  return (await prisma.student.findMany({ where: studentWhere(p), select: { id: true } })).map((s) => s.id)
}

/** May this person open this instructor? (serves one of their places, or teaches one of their single groups) */
export async function canSeeTeacher(user: Who, teacherId: string): Promise<boolean> {
  const p = await loadPlaces(user)
  if (p.all) return true
  const { teacherWhere } = await import('./rules')
  return (await prisma.teacher.count({ where: { id: teacherId, ...teacherWhere(p) } })) > 0
}

/** hunt 18/12: an instructor's own file (papers, qualifications, places, work hours) — another instructor sees only his own,
 * never his colleagues' (canSeeTeacher alone opens every instructor of the branch to an instructor). */
export async function canSeeTeacherFile(user: Who, teacherId: string): Promise<boolean> {
  if ((user as { role?: string }).role === 'TEACHER') return (await prisma.teacher.count({ where: { id: teacherId, userId: (user as { id: string }).id } })) > 0
  return canSeeTeacher(user, teacherId)
}

/** May this person manage this account? (see userWhere) */
export async function canSeeUser(user: Who, userId: string): Promise<boolean> {
  const p = await loadPlaces(user)
  if (p.all || userId === user.id) return true
  const { userWhere } = await import('./rules')
  return (await prisma.user.count({ where: { id: userId, ...userWhere(p, user.id) } })) > 0
}

/** Ids of the accounts this person may see (null = every account). For tables that keep a user id without a relation. */
export async function visibleUserIds(user: Who): Promise<string[] | null> {
  const p = await loadPlaces(user)
  if (p.all) return null
  const { userWhere } = await import('./rules')
  return (await prisma.user.findMany({ where: userWhere(p, user.id), select: { id: true } })).map((u) => u.id)
}

/** Ids of the groups this person may see (null = every group). For tables that keep a group id without a relation. */
export async function visibleGroupIds(p: Places): Promise<string[] | null> {
  if (p.all) return null
  const { groupWhere } = await import('./rules')
  return (await prisma.classSection.findMany({ where: groupWhere(p), select: { id: true } })).map((g) => g.id)
}
