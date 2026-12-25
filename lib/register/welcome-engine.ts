/**
 * Registration د5 «after the confirmation» (owner 6/12) — engine. Pure rules: lib/register/welcome.ts.
 * - welcomeCards: the family's held / confirmed bookings whose child has not attended the group yet (S420), with the first
 *   session, place + map / online, «what to bring» (register settings text `welcomeBring`).
 * - onConfirmed: called when a booking becomes CONFIRMED (lib/bookings/engine tellFamily): the passport's first stamp
 *   (WELCOME = «🎫 boarding pass», S429) + the welcome card ONCE to the family (notification; WhatsApp too when configured).
 * - saveFeedback / feedbackOverview: «was registering easy?» (S434); 1–2 → a CRM call task.
 */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { upcomingSessions } from '@/lib/groups/schedule-calendar'
import { exceptionsForGroup } from '@/lib/groups/calendar-exceptions'
import { publicCatalog } from '@/lib/site/courses-store'
import { allowsCampus, loadPlaces, requestPlaces, type Who as PlaceWho } from '@/lib/places/server'
import { WEEKDAY } from '@/lib/i18n/labels'
import { feedbackNeedsCall, feedbackSummary, welcomeIcs, welcomeMessage, type FeedbackInput, type WelcomeCard } from './welcome'
import { RegisterError, registerSettings } from './engine'
import { bringFor, bringKey } from '@/lib/bring/engine'

/** S2403: the child's first session = the group's next session in its cycle (held dates of this cycle + 1). */
async function bringOfFirst(groupId: string) {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { currentCycleStartDate: true, startDate: true } })
  const from = g?.currentCycleStartDate ?? g?.startDate ?? null
  const held = from ? (await prisma.$queryRaw<{ n: bigint }[]>`SELECT COUNT(DISTINCT r.attendanceDate) AS n FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId WHERE e.classSectionId = ${groupId} AND r.attendanceDate >= ${from}`)[0]?.n ?? 0n : 0n
  const no = Number(held) + 1
  return (await bringFor([{ groupId, sessionInCycle: no }])).get(bringKey(groupId, no)) ?? null
}

const SHOWN = ['HOLD', 'CONFIRMED'] as const
const DAY = 86_400_000

type BookingRow = { id: string; guardianId: string; studentId: string | null; memberId: string | null; listingSlug: string; classSectionId: string | null; status: string; createdAt: Date }

async function cardOf(b: BookingRow): Promise<WelcomeCard | null> {
  if (!b.classSectionId) return null
  const g = await prisma.classSection.findUnique({
    where: { id: b.classSectionId },
    select: { kind: true, className: true, sectionName: true, scheduleSlots: true, startDate: true, onlineMeetingUrl: true, campus: { select: { name: true, address: true, mapUrl: true, kind: true } } },
  })
  if (!g) return null
  const [child, course, settings] = await Promise.all([
    b.studentId ? prisma.student.findUnique({ where: { id: b.studentId }, select: { firstName: true } })
      : b.memberId ? prisma.familyMember.findUnique({ where: { id: b.memberId }, select: { firstName: true } }) : null,
    publicCatalog({ slug: b.listingSlug }).then((l) => l[0] ?? null),
    registerSettings(),
  ])
  const slots = Array.isArray(g.scheduleSlots) ? (g.scheduleSlots as { dayOfWeek: number; time: string }[]).filter((s) => typeof s?.dayOfWeek === 'number' && typeof s?.time === 'string') : []
  const today = cairoToday()
  const from = g.startDate && g.startDate.toISOString().slice(0, 10) > today ? g.startDate.toISOString().slice(0, 10) : today
  const ex = slots.length ? await exceptionsForGroup(b.classSectionId) : null
  const next = slots.length ? upcomingSessions({ slots, from, count: 1, ...ex! })[0] ?? null : null
  const online = g.campus.kind === 'ONLINE'
  return {
    bookingId: b.id,
    childName: child?.firstName ?? '',
    course: course?.title ?? { en: b.listingSlug, ar: b.listingSlug },
    groupName: [g.className, g.sectionName].filter(Boolean).join(' '),
    online,
    firstSession: next ? { date: next.date, time: next.time } : null,
    place: online ? null : { name: g.campus.name, address: g.campus.address || null, mapUrl: g.campus.mapUrl || null },
    onlineUrl: online ? g.onlineMeetingUrl ?? null : null,
    // S2403: the note of this group's next session (session > level > course > track), else the general sentence
    bring: (next ? await bringOfFirst(b.classSectionId) : null) ?? settings.texts.welcomeBring,
    confirmed: b.status === 'CONFIRMED',
    recorded: g.kind === 'RECORDED',
  }
}

/** «Saturday 12/12» in the reader's language (Latin digits, owner rule). */
const dayText = (date: string, lang: 'en' | 'ar') => {
  const d = new Date(`${date}T12:00:00Z`)
  return `${WEEKDAY[lang][d.getUTCDay()]} ${d.getUTCDate()}/${d.getUTCMonth() + 1}`
}
const texts = (c: WelcomeCard, link: string) => ({
  en: welcomeMessage(c, 'en', c.firstSession ? dayText(c.firstSession.date, 'en') : null, link),
  ar: welcomeMessage(c, 'ar', c.firstSession ? dayText(c.firstSession.date, 'ar') : null, link),
})
const siteUrl = () => (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')

/** The family's welcome cards: bookings of the last 60 days, held or confirmed, whose child has not attended that group yet. */
export async function welcomeCards(guardianId: string, onlyIds?: string[]) {
  // S2568: right after the desk took the money the card still said «confirmed once the first invoice is paid»
  await (await import('@/lib/bookings/engine')).syncBookings({ guardianId }).catch((e) => console.error('[WELCOME] sync', e))
  const rows = await prisma.courseBooking.findMany({
    where: { guardianId, status: { in: [...SHOWN] }, classSectionId: { not: null }, createdAt: { gte: new Date(Date.now() - 60 * DAY) }, ...(onlyIds ? { id: { in: onlyIds } } : {}) },
    orderBy: { createdAt: 'desc' }, take: 10,
    select: { id: true, guardianId: true, studentId: true, memberId: true, listingSlug: true, classSectionId: true, status: true, createdAt: true },
  })
  const out: (WelcomeCard & { text: { en: string; ar: string } })[] = []
  for (const b of rows) {
    if (b.studentId && (await prisma.enrollmentAttendanceRecord.count({ where: { studentEnrollment: { studentId: b.studentId, classSectionId: b.classSectionId! }, status: { in: ['PRESENT', 'LATE'] } } }))) continue
    // S897 (owner 12/12): a recorded course has no attendance — the card closes once the child opened a lesson of it
    if (b.studentId && ((await prisma.lessonView.count({ where: { studentId: b.studentId, classSectionId: b.classSectionId! } })) || (await prisma.lessonProgress.count({ where: { studentId: b.studentId, classSectionId: b.classSectionId! } })))) continue
    const c = await cardOf(b)
    if (c) out.push({ ...c, text: texts(c, `${siteUrl()}/dashboard/parent-home`) })
  }
  return out
}

/** One booking's calendar file (the family's own, or staff of the family desk). */
export async function bookingIcs(bookingId: string, guardianId: string | null) {
  const b = await prisma.courseBooking.findUnique({ where: { id: bookingId }, select: { id: true, guardianId: true, studentId: true, memberId: true, listingSlug: true, classSectionId: true, status: true, createdAt: true } })
  if (!b || (guardianId && b.guardianId !== guardianId)) throw new RegisterError('NOT_FOUND', 'Not found · مش موجود', 404)
  const c = await cardOf(b)
  const minutes = (await (await import('@/lib/passport/engine')).getPassportSettings()).sessionMinutes || 60
  const ics = c ? welcomeIcs(c, { minutes, now: new Date(), description: texts(c, `${siteUrl()}/dashboard/parent-home`).ar }) : null
  if (!ics) throw new RegisterError('NO_TIME', 'The group has no time yet · الجروب لسه مالوش ميعاد', 409)
  return ics
}

/** A booking became CONFIRMED: the first passport stamp + the welcome card once (never breaks the booking). */
export async function onConfirmed(bookingId: string) {
  try {
    const b = await prisma.courseBooking.findUnique({ where: { id: bookingId }, select: { id: true, guardianId: true, studentId: true, memberId: true, listingSlug: true, classSectionId: true, status: true, createdAt: true } })
    if (!b?.studentId || b.status !== 'CONFIRMED') return
    await (await import('@/lib/passport/engine')).evaluateStamps(b.studentId).catch((e) => console.warn('[WELCOME_STAMP]', e))
    const first = await prisma.courseBooking.updateMany({ where: { id: b.id, welcomedAt: null }, data: { welcomedAt: new Date() } })
    if (!first.count) return
    const c = await cardOf(b)
    if (!c) return
    const t = texts(c, `${siteUrl()}/dashboard/parent-home`)
    const { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies([b.studentId], 'REGISTER_WELCOME', () => ({
      title: `Welcome to TechNova, ${c.childName}! 🎫`, titleAr: `أهلاً بـ ${c.childName} في TechNova! 🎫`,
      message: t.en, messageAr: t.ar, relatedId: b.id,
    }))
  } catch (e) { console.warn('[WELCOME]', e) }
}

// ── S434 «was registering easy?» ─────────────────────────────────────────────

type FeedbackWho = { kind: 'FAMILY'; guardianId: string; userId: string } | { kind: 'STAFF'; userId: string; role: string }

export async function saveFeedback(w: FeedbackWho, v: FeedbackInput) {
  const b = await prisma.courseBooking.findUnique({ where: { id: v.bookingId }, select: { id: true, guardianId: true, campusId: true } })
  // hunt 9/12: the desk answers only for bookings in its own places (like /api/bookings/[id])
  const outside = w.kind === 'STAFF' && !!b?.campusId && !allowsCampus(await loadPlaces({ id: w.userId, role: w.role }), b.campusId)
  if (!b || outside || (w.kind === 'FAMILY' && b.guardianId !== w.guardianId)) throw new RegisterError('NOT_FOUND', 'Not found · مش موجود', 404)
  const had = await prisma.registerFeedback.findUnique({ where: { bookingId: b.id }, select: { id: true } })
  if (had) return { saved: false }
  await prisma.registerFeedback.create({ data: { bookingId: b.id, guardianId: b.guardianId, userId: w.userId, source: w.kind === 'FAMILY' ? 'REGISTER' : 'BRANCH_DESK', score: v.score, note: v.note || null } })
  if (feedbackNeedsCall(v.score)) await callTask(b.guardianId, b.id, v.score, v.note ?? null)
  return { saved: true }
}

async function callTask(guardianId: string, bookingId: string, score: number, note: string | null) {
  const { familyCallTask } = await import('./crm-task')
  await familyCallTask(guardianId, {
    refType: 'REGISTER_FEEDBACK', refId: bookingId, workingHours: 8,
    note: `Registering was hard (${score}/5)${note ? `: ${note}` : ''} · التسجيل كان صعب (${score}/5)${note ? `: ${note}` : ''}`,
    title: `Call the family: registering was hard (${score}/5) · كلّم العيلة: التسجيل كان صعب (${score}/5)`,
  })
}

/** The team: answers of the last N days in my places (a booking with no branch = everyone's). */
export async function feedbackOverview(user: PlaceWho, days = 90) {
  const p = await requestPlaces(user)
  const rows = await prisma.registerFeedback.findMany({ where: { createdAt: { gte: new Date(Date.now() - days * DAY) } }, orderBy: { createdAt: 'desc' }, take: 1000, select: { bookingId: true, score: true, note: true, source: true, createdAt: true } })
  let shown = rows
  if (!p.all) {
    const places = new Map((await prisma.courseBooking.findMany({ where: { id: { in: rows.map((r) => r.bookingId) } }, select: { id: true, campusId: true } })).map((b) => [b.id, b.campusId]))
    shown = rows.filter((r) => { const c = places.get(r.bookingId); return !c || p.campusIds.includes(c) })
  }
  return { days, ...feedbackSummary(shown.map((r) => r.score)), recentLow: shown.filter((r) => feedbackNeedsCall(r.score)).slice(0, 10) }
}
