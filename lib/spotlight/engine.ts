/**
 * Item 6 batch 6-3 (owner 1/12 «المهم دلوقتي»): what each person sees (by role, their children's places / tracks /
 * levels / groups / ages, dates, how it goes away, its form answered or not), recording views / clicks / closes, the
 * numbers, and «remind the ones who did not fill it». Pure rules: ./rules.ts.
 */
import { prisma } from '@/lib/prisma'
import { notifyUsers } from '@/lib/notifications/events'
import { loadPlaces } from '@/lib/places/server'
import { ageOn, checkSpotlight, inAudience, spotlightInputSchema, stillShows, type Audience, type HideMode, type Placement, type ViewerFacts, type Who } from './rules'

type User = { id: string; role: string }
export class SpotlightError extends Error {
  constructor(public code: 'NOT_FOUND' | 'INVALID', message: string) { super(message) }
}

const FAMILY = ['PARENT', 'GUARDIAN']
const STAFF = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING']
export const whoOf = (role: string | null | undefined): Who => (!role ? 'PUBLIC' : FAMILY.includes(role) ? 'PARENT' : role === 'STUDENT' ? 'STUDENT' : role === 'TEACHER' ? 'TEACHER' : STAFF.includes(role) ? 'STAFF' : 'PUBLIC')

// ── make / change ───────────────────────────────────────────────────────────

const toData = (input: unknown) => {
  const v = spotlightInputSchema.parse(input)
  const problems = checkSpotlight({ ...v, hideMode: v.hideMode as HideMode, audience: v.audience as Audience, placements: v.placements as Placement[] })
  if (problems.length) throw new SpotlightError('INVALID', problems.join(' — '))
  return {
    ...v, audience: v.audience as object, placements: v.placements as string[],
    countdownTo: v.countdownTo ? new Date(v.countdownTo) : null, startsAt: v.startsAt ? new Date(v.startsAt) : null, endsAt: v.endsAt ? new Date(v.endsAt) : null,
  } as never
}

export async function listSpotlights(user: User) {
  const p = await loadPlaces(user)
  return prisma.spotlight.findMany({ where: p.all ? {} : { OR: [{ campusId: null }, { campusId: { in: p.campusIds } }] }, orderBy: [{ isActive: 'desc' }, { updatedAt: 'desc' }], take: 200 })
}

export async function saveSpotlight(user: User, id: string | null, input: unknown) {
  const data = toData(input)
  if (!id) {
    const p = await loadPlaces(user)
    return prisma.spotlight.create({ data: { ...(data as object), createdById: user.id, campusId: p.all ? null : p.primary } as never, select: { id: true } })
  }
  if (!(await prisma.spotlight.findUnique({ where: { id }, select: { id: true } }))) throw new SpotlightError('NOT_FOUND', 'Not found · مش موجود')
  return prisma.spotlight.update({ where: { id }, data, select: { id: true } })
}

export async function deleteSpotlight(id: string) {
  await prisma.spotlightSeen.deleteMany({ where: { spotlightId: id } })
  await prisma.spotlight.delete({ where: { id } }).catch(() => { throw new SpotlightError('NOT_FOUND', 'Not found · مش موجود') })
}

// ── who is looking ──────────────────────────────────────────────────────────

async function factsOfStudents(studentIds: string[], extraAges: number[] = []): Promise<Omit<ViewerFacts, 'role'>> {
  const today = new Date()
  const [students, enr] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: studentIds } }, select: { campusId: true, dateOfBirth: true } }),
    prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, status: 'ACTIVE' }, select: { classSection: { select: { id: true, campusId: true, levelId: true, level: { select: { subject: { select: { trackId: true } } } } } } } }),
  ])
  const uniq = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))]
  return {
    campusIds: uniq([...students.map((s) => s.campusId), ...enr.map((e) => e.classSection.campusId)]),
    groupIds: uniq(enr.map((e) => e.classSection.id)),
    levelIds: uniq(enr.map((e) => e.classSection.levelId)),
    trackIds: uniq(enr.map((e) => e.classSection.level?.subject?.trackId)),
    ages: [...students.map((s) => ageOn(s.dateOfBirth, today)), ...extraAges],
  }
}

export async function viewerFacts(user: User | null): Promise<ViewerFacts> {
  const role = whoOf(user?.role)
  const none = { campusIds: [], trackIds: [], levelIds: [], groupIds: [], ages: [] }
  if (!user || role === 'PUBLIC') return { role: 'PUBLIC', ...none }
  if (role === 'PARENT') {
    const g = await prisma.guardian.findUnique({ where: { userId: user.id }, select: { students: { where: { isActive: true }, select: { id: true } }, members: { where: { studentId: null }, select: { dateOfBirth: true } } } })
    if (!g) return { role, ...none }
    const today = new Date()
    return { role, ...(await factsOfStudents(g.students.map((s) => s.id), g.members.map((m) => ageOn(m.dateOfBirth, today)))) }
  }
  if (role === 'STUDENT') {
    const s = await prisma.student.findUnique({ where: { userId: user.id }, select: { id: true } })
    return s ? { role, ...(await factsOfStudents([s.id])) } : { role, ...none }
  }
  if (role === 'TEACHER') {
    const t = await prisma.teacher.findFirst({ where: { userId: user.id }, select: { id: true } })
    const offers = t ? await prisma.subjectOffering.findMany({ where: { teacherId: t.id }, select: { classSection: { select: { id: true, campusId: true, levelId: true, level: { select: { subject: { select: { trackId: true } } } } } } } }) : []
    const u = (xs: (string | null | undefined)[]) => [...new Set(xs.filter((x): x is string => !!x))]
    return { role, campusIds: u(offers.map((o) => o.classSection.campusId)), groupIds: u(offers.map((o) => o.classSection.id)), levelIds: u(offers.map((o) => o.classSection.levelId)), trackIds: u(offers.map((o) => o.classSection.level?.subject?.trackId)), ages: [] }
  }
  // staff: their places (all places = every campus)
  const p = await loadPlaces(user)
  const campusIds = p.all ? (await prisma.campus.findMany({ select: { id: true } })).map((c) => c.id) : p.campusIds
  return { role: 'STAFF', campusIds, trackIds: [], levelIds: [], groupIds: [], ages: [] }
}

const viewerKey = (user: User | null, visitor: string | null) => (user ? `u:${user.id}` : visitor && /^[A-Za-z0-9_-]{8,40}$/.test(visitor) ? `v:${visitor}` : null)

/** Did this person answer the Spotlight's form? (by their account, or their family) */
async function answered(formIds: string[], user: User | null): Promise<Set<string>> {
  if (!user || !formIds.length) return new Set()
  const g = FAMILY.includes(user.role) ? await prisma.guardian.findUnique({ where: { userId: user.id }, select: { id: true } }) : null
  const rows = await prisma.formResponse.findMany({ where: { formId: { in: formIds }, status: { not: 'REJECTED' }, OR: [{ userId: user.id }, ...(g ? [{ guardianId: g.id }] : [])] }, select: { formId: true } })
  return new Set(rows.map((r) => r.formId))
}

/** What this person sees in one place: the team's own ones + the next event that suits the family (S1298, batch 3 of events). */
export async function spotlightsFor(user: User | null, visitor: string | null, placement: Placement, count = true) {
  const own = await storedFor(user, visitor, placement, count)
  if (!(placement === 'DASH_BAR' && user && FAMILY.includes(user.role)) && !(placement === 'SITE_BAR' && !user)) return own
  const key = viewerKey(user, visitor)
  const { eventSpot } = await import('@/lib/events/bar')
  const ev = await eventSpot(user?.id ?? null, key).catch((err) => { console.warn('[EVENT_BAR]', err); return null })
  if (!ev) return own
  if (count && key) await prisma.spotlightSeen.upsert({ where: { spotlightId_viewer: { spotlightId: ev.id, viewer: key } }, create: { spotlightId: ev.id, viewer: key, views: 1 }, update: { views: { increment: 1 } } })
  // the most important one of the team stays first
  return [...own.slice(0, 1), ev, ...own.slice(1)]
}

/** The ones the team wrote (newest / most important first). Counts a view for each one shown. */
async function storedFor(user: User | null, visitor: string | null, placement: Placement, count = true) {
  const now = new Date()
  const rows = await prisma.spotlight.findMany({
    where: { isActive: true, OR: [{ startsAt: null }, { startsAt: { lte: now } }], AND: [{ OR: [{ endsAt: null }, { endsAt: { gte: now } }] }] },
    orderBy: [{ priority: 'desc' }, { updatedAt: 'desc' }], take: 50,
  })
  const mine = rows.filter((r) => (r.placements as string[]).includes(placement))
  if (!mine.length) return []
  const facts = await viewerFacts(user)
  const key = viewerKey(user, visitor)
  const forMe = mine.filter((r) => inAudience(r.audience as Audience, facts))
  const seen = key ? await prisma.spotlightSeen.findMany({ where: { viewer: key, spotlightId: { in: forMe.map((r) => r.id) } } }) : []
  const done = await answered(forMe.map((r) => r.formId).filter((x): x is string => !!x), user)
  const forms = forMe.some((r) => r.formId) ? await prisma.formDef.findMany({ where: { id: { in: forMe.map((r) => r.formId!).filter(Boolean) } }, select: { id: true, slug: true } }) : []
  const out = forMe.filter((r) => stillShows({ ...r, hideMode: r.hideMode as HideMode }, seen.find((s) => s.spotlightId === r.id) ?? null, !!(r.formId && done.has(r.formId)), now))
  if (count && key && out.length) {
    await Promise.all(out.map((r) => prisma.spotlightSeen.upsert({ where: { spotlightId_viewer: { spotlightId: r.id, viewer: key } }, create: { spotlightId: r.id, viewer: key, views: 1 }, update: { views: { increment: 1 } } }).catch(() => null)))
  }
  return out.map((r) => ({
    id: r.id, titleEn: r.titleEn, titleAr: r.titleAr, textEn: r.textEn, textAr: r.textAr, emoji: r.emoji, imageUrl: r.imageUrl,
    buttonEn: r.buttonEn, buttonAr: r.buttonAr, href: r.formId ? `/f/${forms.find((f) => f.id === r.formId)?.slug ?? ''}` : r.buttonHref,
    countdownTo: r.countdownTo, tone: r.tone, hideMode: r.hideMode, mandatory: r.hideMode === 'MANDATORY' && !!r.formId,
  }))
}

export async function markSpotlight(id: string, user: User | null, visitor: string | null, what: 'CLICK' | 'CLOSE') {
  const key = viewerKey(user, visitor)
  if (!key) return
  const s = /^ev:/.test(id)
    ? (await prisma.event.count({ where: { id: id.slice(3) } })) ? { hideMode: 'CLICK' } : null
    : await prisma.spotlight.findUnique({ where: { id }, select: { hideMode: true } })
  if (!s) return
  // a mandatory one cannot be closed
  if (what === 'CLOSE' && s.hideMode === 'MANDATORY') return
  const data = what === 'CLICK' ? { clickedAt: new Date() } : { closedAt: new Date() }
  await prisma.spotlightSeen.upsert({ where: { spotlightId_viewer: { spotlightId: id, viewer: key } }, create: { spotlightId: id, viewer: key, views: 1, ...data }, update: data })
}

// ── numbers and «remind them» ───────────────────────────────────────────────

/** The accounts a Spotlight is for (parents / students only — the people a form can be asked of). */
async function targetUsers(a: Audience): Promise<string[]> {
  const out = new Set<string>()
  const filtered = !!(a.campusIds?.length || a.trackIds?.length || a.levelIds?.length || a.groupIds?.length || a.minAge != null || a.maxAge != null)
  if (!a.roles.includes('PARENT') && !a.roles.includes('STUDENT')) return []
  const students = await prisma.student.findMany({
    where: { isActive: true, ...(filtered ? { enrollments: { some: { status: 'ACTIVE', classSection: {
      ...(a.groupIds?.length ? { id: { in: a.groupIds } } : {}),
      ...(a.campusIds?.length ? { campusId: { in: a.campusIds } } : {}),
      ...(a.levelIds?.length ? { levelId: { in: a.levelIds } } : {}),
      ...(a.trackIds?.length ? { level: { subject: { trackId: { in: a.trackIds } } } } : {}),
    } } } } : {}) },
    select: { userId: true, dateOfBirth: true, guardians: { select: { userId: true } } }, take: 5000,
  } as never) as unknown as { userId: string; dateOfBirth: Date; guardians: { userId: string }[] }[]
  const today = new Date()
  for (const s of students) {
    const age = ageOn(s.dateOfBirth, today)
    if ((a.minAge != null && age < a.minAge) || (a.maxAge != null && age > a.maxAge)) continue
    if (a.roles.includes('STUDENT')) out.add(s.userId)
    if (a.roles.includes('PARENT')) for (const g of s.guardians) out.add(g.userId)
  }
  return [...out]
}

export async function spotlightStats(id: string) {
  const s = await prisma.spotlight.findUnique({ where: { id } })
  if (!s) throw new SpotlightError('NOT_FOUND', 'Not found · مش موجود')
  const seen = await prisma.spotlightSeen.findMany({ where: { spotlightId: id }, select: { viewer: true, views: true, clickedAt: true, closedAt: true } })
  const out = { people: seen.length, views: seen.reduce((n, x) => n + x.views, 0), clicked: seen.filter((x) => x.clickedAt).length, closed: seen.filter((x) => x.closedAt).length, target: null as number | null, done: null as number | null, notDone: null as number | null }
  if (s.formId) {
    const target = await targetUsers(s.audience as Audience)
    const answers = await prisma.formResponse.findMany({ where: { formId: s.formId, status: { not: 'REJECTED' } }, select: { userId: true, guardianId: true } })
    const gUsers = await prisma.guardian.findMany({ where: { id: { in: answers.map((x) => x.guardianId).filter((x): x is string => !!x) } }, select: { userId: true } })
    const doneUsers = new Set([...answers.map((x) => x.userId).filter((x): x is string => !!x), ...gUsers.map((g) => g.userId)])
    out.target = target.length
    out.done = target.filter((u) => doneUsers.has(u)).length
    out.notDone = out.target - out.done
  }
  return out
}

/** «Remind them»: a bell to every person of the audience who has not answered the form (once a day at most each). */
export async function remindNotDone(id: string) {
  const s = await prisma.spotlight.findUnique({ where: { id } })
  if (!s?.formId) throw new SpotlightError('INVALID', 'Only for a Spotlight with a form · بس للي فيها فورم')
  const target = await targetUsers(s.audience as Audience)
  const answers = await prisma.formResponse.findMany({ where: { formId: s.formId, status: { not: 'REJECTED' } }, select: { userId: true, guardianId: true } })
  const gUsers = await prisma.guardian.findMany({ where: { id: { in: answers.map((x) => x.guardianId).filter((x): x is string => !!x) } }, select: { userId: true } })
  const done = new Set([...answers.map((x) => x.userId).filter((x): x is string => !!x), ...gUsers.map((g) => g.userId)])
  const dayAgo = new Date(Date.now() - 86_400_000)
  const recent = new Set((await prisma.spotlightSeen.findMany({ where: { spotlightId: id, remindedAt: { gte: dayAgo } }, select: { viewer: true } })).map((x) => x.viewer.slice(2)))
  const to = target.filter((u) => !done.has(u) && !recent.has(u))
  const form = await prisma.formDef.findUnique({ where: { id: s.formId }, select: { slug: true, titleEn: true, titleAr: true } })
  await notifyUsers(to, 'FORM_MESSAGE', {
    title: s.titleEn || form?.titleEn || 'Reminder', message: `${form?.titleEn ?? ''} — please fill it: /f/${form?.slug ?? ''}`,
    titleAr: s.titleAr || form?.titleAr || 'تذكير', messageAr: `${form?.titleAr ?? ''} — من فضلك املاه: /f/${form?.slug ?? ''}`, relatedId: s.formId,
  })
  await Promise.all(to.map((u) => prisma.spotlightSeen.upsert({ where: { spotlightId_viewer: { spotlightId: id, viewer: `u:${u}` } }, create: { spotlightId: id, viewer: `u:${u}`, views: 0, remindedAt: new Date() }, update: { remindedAt: new Date() } }).catch(() => null)))
  return { reminded: to.length }
}
