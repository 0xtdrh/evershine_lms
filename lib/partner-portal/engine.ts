/**
 * Partners B1: what a partner person sees in the portal. Every function takes the portal context (lib/partner-portal/server.ts)
 * and reads ONLY through `scope(ctx)` — the partner's own places and, for a viewer, the groups given to him.
 * Never returned: parents' phones / e-mails, medical notes, addresses, what a family paid, instructors' pay, our profit.
 */
import { prisma } from '@/lib/prisma'
import { branchOnly, viewerGroups } from './server'
import { cairoToday } from '@/lib/dates/cairo'
import { cleanSlots } from '@/lib/groups/schedule-calendar'
import { slotsOnDate } from './day-slots'
import { joinStats, ensureJoinCode } from '@/lib/partners/join'
import { demoGroup, demoGroups, demoHome, demoReferral, demoSeats, demoToday } from './demo'
import type { PortalCtx } from './server'
import { arrivalsToday, bodyCollects, marksToday } from './ops'
import { attendancePct, childName, shortChildName, screensFor, teaches, ownTrainerLabel, trainerLabel, weekSteps, type Coop, type WeekStep } from './rules'

const DAY = 86_400_000
const PRESENT = ['PRESENT', 'LATE']
const dayOf = (d: Date) => d.toISOString().slice(0, 10)

/** The partner's places and the groups this person may see (a viewer with given groups sees only those). */
export async function scope(ctx: PortalCtx) {
  const places = await prisma.campus.findMany({ where: { partnerId: ctx.partnerId, ...(branchOnly(ctx) && { id: { in: branchOnly(ctx)! } }) }, select: { id: true, name: true } })
  const placeIds = places.map((p) => p.id)
  const only = await viewerGroups(ctx)
  const groupWhere = { campusId: { in: placeIds }, ...(only && { id: { in: only } }) }
  // owner 17/12: a class teacher with no class given sees none — the screen says why
  return { places, placeIds, groupWhere, noClassGiven: !!only && only.length === 0 }
}

/** May this person open this group? (the one check every group route uses) */
export async function groupInScope(ctx: PortalCtx, groupId: string) {
  const { groupWhere } = await scope(ctx)
  return prisma.classSection.findFirst({ where: { AND: [groupWhere, { id: groupId }] }, select: { id: true, campusId: true, programmeId: true, scheduleSlots: true, unnamedHeadcount: true } })
}

async function loadGroups(ctx: PortalCtx) {
  const { groupWhere, places, noClassGiven } = await scope(ctx)
  const rows = await prisma.classSection.findMany({
    where: { ...groupWhere, status: 'ACTIVE', kind: { not: 'RECORDED' } },
    orderBy: [{ className: 'asc' }, { sectionName: 'asc' }],
    select: {
      id: true, className: true, sectionName: true, campusId: true, programmeId: true, scheduleSlots: true, startDate: true, unnamedHeadcount: true, maxStudents: true,
      level: { select: { name: true, subject: { select: { name: true } } } },
      subjectOfferings: { where: { teacherId: { not: null } }, orderBy: { createdAt: 'desc' }, take: 1, select: { teacher: { select: { firstName: true, partnerId: true } } } },
      _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
    },
  })
  return { rows, places, noClassGiven }
}

const slotText = (raw: unknown) => cleanSlots(raw).map((s) => ({ dayOfWeek: s.dayOfWeek, time: s.time }))

/** Present / all records per enrolment since `from` (one grouped query). */
async function attendanceOf(enrollmentIds: string[], from: Date) {
  if (!enrollmentIds.length) return new Map<string, { present: number; total: number }>()
  const rows = await prisma.enrollmentAttendanceRecord.groupBy({ by: ['studentEnrollmentId', 'status'], where: { studentEnrollmentId: { in: enrollmentIds }, attendanceDate: { gte: from } }, _count: { _all: true } })
  const out = new Map<string, { present: number; total: number }>()
  for (const r of rows) {
    const cur = out.get(r.studentEnrollmentId) ?? { present: 0, total: 0 }
    cur.total += r._count._all
    if (PRESENT.includes(r.status)) cur.present += r._count._all
    out.set(r.studentEnrollmentId, cur)
  }
  return out
}

// ── home ─────────────────────────────────────────────────────────────────────
export async function portalHome(ctx: PortalCtx) {
  const money = await (await import('./money')).moneyAllowed(ctx)
  const base = { partner: { name: ctx.partnerName, kind: ctx.kind }, role: ctx.role, coops: ctx.coops, screens: screensFor(ctx.coops, ctx.role, { money, collect: ctx.demo ? false : await bodyCollects(ctx.partnerId), events: await (await import('@/lib/events/partner-portal')).hasEvents(ctx), branch: !!branchOnly(ctx), addons: await (await import('@/lib/partners/addons')).hasAddons(ctx) }), preview: ctx.preview, demo: ctx.demo, today: cairoToday() }
  if (ctx.demo) return { ...base, ...demoHome(ctx.demo) }

  const out: Record<string, unknown> = {}
  if (teaches(ctx.coops)) {
    const { rows } = await loadGroups(ctx)
    const ids = rows.map((g) => g.id)
    const enrolments = await prisma.studentEnrollment.findMany({ where: { classSectionId: { in: ids }, status: 'ACTIVE' }, select: { id: true } })
    const att = await attendanceOf(enrolments.map((e) => e.id), new Date(Date.now() - 30 * DAY))
    let present = 0, total = 0, low = 0
    for (const a of att.values()) { present += a.present; total += a.total; if (a.total >= 3 && a.present / a.total < 0.6) low++ }
    const today = cairoToday()
    const todaySlots = await slotsOnDate(rows.map((g) => ({ id: g.id, campusId: g.campusId, scheduleSlots: g.scheduleSlots })), today)
    out.teaching = {
      groups: rows.length,
      students: enrolments.length + rows.reduce((s, g) => s + (g._count.enrollments ? 0 : g.unnamedHeadcount ?? 0), 0),
      attendancePct: attendancePct(present, total),
      sessionsToday: [...todaySlots.values()].reduce((s, v) => s + v.length, 0),
      needAttention: low,
    }
  }
  if (ctx.coops.includes('REFERRAL')) out.referral = await joinStats(ctx.partnerId)
  if (ctx.coops.includes('SPONSOR')) {
    const seats = await prisma.partnerSeat.count({ where: { partnerId: ctx.partnerId, isActive: true } })
    out.sponsor = { seats }
  }
  if (ctx.role === 'MANAGER') {
    const c = await prisma.partnerContract.findFirst({ where: { partnerId: ctx.partnerId, endDate: { not: null } }, orderBy: { endDate: 'desc' }, select: { endDate: true, title: true } })
    out.contract = c?.endDate ? { title: c.title, endDate: dayOf(c.endDate) } : null
  }
  out.notices = await (await import('./growth')).unreadNotices(ctx)
  const week = await weekState(ctx)
  return { ...base, ...out, week: { done: week.steps.filter((s) => s.done).length, total: week.steps.length } }
}

/** S2572: the body's own instructor was shown to it as «TechNova instructor»: it knows its own person, so the name is shown. */
const trainerOf = (ctx: PortalCtx, t: { firstName: string; partnerId: string | null } | null | undefined) =>
  t?.partnerId && t.partnerId === ctx.partnerId ? ownTrainerLabel(t.firstName) : trainerLabel(t?.firstName, !!ctx.switches.showTrainerName)

// ── programmes & groups ──────────────────────────────────────────────────────
export async function portalGroups(ctx: PortalCtx) {
  if (ctx.demo) return demoGroups(ctx.demo)
  const { rows, places, noClassGiven } = await loadGroups(ctx)
  const programmes = await prisma.partnerProgramme.findMany({ where: { partnerId: ctx.partnerId, isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, shape: true, coop: true } })
  const placeName = new Map(places.map((p) => [p.id, p.name]))
  const groups = rows.map((g) => ({
    id: g.id,
    name: `${g.className} ${g.sectionName ?? ''}`.trim(),
    place: placeName.get(g.campusId) ?? '',
    programmeId: g.programmeId && programmes.some((p) => p.id === g.programmeId) ? g.programmeId : null,
    course: g.level?.subject?.name ?? null,
    level: g.level?.name ?? null,
    slots: slotText(g.scheduleSlots),
    students: g._count.enrollments || g.unnamedHeadcount || 0,
    unnamed: !g._count.enrollments && !!g.unnamedHeadcount,
    maxStudents: g.maxStudents,
    started: !!g.startDate,
    trainer: trainerOf(ctx, g.subjectOfferings[0]?.teacher),
  }))
  return { programmes, groups, places: places.length > 1 ? places : [], noClassGiven }
}

export async function portalGroup(ctx: PortalCtx, groupId: string) {
  if (ctx.demo) return demoGroup(ctx.demo, groupId)
  const g = await groupInScope(ctx, groupId)
  if (!g) return null
  const full = await prisma.classSection.findUnique({
    where: { id: g.id },
    select: {
      id: true, className: true, sectionName: true, scheduleSlots: true, unnamedHeadcount: true,
      level: { select: { name: true, subject: { select: { name: true } } } },
      enrollments: { where: { status: 'ACTIVE' }, select: { id: true, student: { select: { firstName: true, lastName: true } } } },
    },
  })
  if (!full) return null
  const since = new Date(Date.now() - 60 * DAY)
  const ids = full.enrollments.map((e) => e.id)
  const att = await attendanceOf(ids, since)
  const records = ids.length ? await prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollmentId: { in: ids }, attendanceDate: { gte: since } }, orderBy: { attendanceDate: 'desc' }, select: { studentEnrollmentId: true, attendanceDate: true, status: true } }) : []
  const dates = [...new Set(records.map((r) => dayOf(r.attendanceDate)))].slice(0, 8)
  const noNames = !!ctx.switches.noNames
  const students = full.enrollments
    .map((e, i) => {
      const a = att.get(e.id) ?? { present: 0, total: 0 }
      const mine = records.filter((r) => r.studentEnrollmentId === e.id)
      return {
        // the enrolment id never leaves: a row number is enough for the screen
        key: i + 1,
        name: noNames ? `طالب ${i + 1}` : childName(e.student.firstName, e.student.lastName),
        present: a.present, total: a.total, pct: attendancePct(a.present, a.total),
        last: dates.map((d) => mine.find((r) => dayOf(r.attendanceDate) === d)?.status ?? null),
      }
    })
    .sort((a, b) => a.name.localeCompare(b.name, 'ar'))
  const logs = await prisma.groupSessionLog.findMany({ where: { classSectionId: g.id, sessionDate: { gte: since } }, orderBy: { sessionDate: 'desc' }, take: 12, select: { sessionDate: true, status: true, headcount: true } })
  return {
    id: full.id, name: `${full.className} ${full.sectionName ?? ''}`.trim(), course: full.level?.subject?.name ?? null, level: full.level?.name ?? null,
    slots: slotText(full.scheduleSlots), dates, students, unnamedHeadcount: full.unnamedHeadcount,
    sessions: logs.map((l) => ({ date: dayOf(l.sessionDate), status: l.status, headcount: l.headcount })),
  }
}

// ── today, as it happens ─────────────────────────────────────────────────────
export type TodayState = 'SCHEDULED' | 'RECORDED' | 'CANCELLED'
export async function portalToday(ctx: PortalCtx) {
  if (ctx.demo) return demoToday(ctx.demo)
  const { rows, places } = await loadGroups(ctx)
  const today = cairoToday()
  const day = new Date(`${today}T00:00:00.000Z`)
  const ids = rows.map((g) => g.id)
  const slots = await slotsOnDate(rows.map((g) => ({ id: g.id, campusId: g.campusId, scheduleSlots: g.scheduleSlots })), today)
  const [logs, cancelled, marked, programmes] = await Promise.all([
    prisma.groupSessionLog.findMany({ where: { classSectionId: { in: ids }, sessionDate: day }, select: { classSectionId: true, status: true, headcount: true } }),
    prisma.cancelledSession.findMany({ where: { classSectionId: { in: ids }, date: day }, select: { classSectionId: true } }),
    prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: day, studentEnrollment: { classSectionId: { in: ids } } }, select: { status: true, studentEnrollment: { select: { classSectionId: true } } } }),
    prisma.partnerProgramme.findMany({ where: { partnerId: ctx.partnerId }, select: { id: true, coop: true } }),
  ])
  const coopOf = new Map(programmes.map((p) => [p.id, p.coop as Coop]))
  const placeName = new Map(places.map((p) => [p.id, p.name]))
  // B2-b: when our instructor scanned the QR in the hall (S795) and what the body said about the session (S497)
  const [arrived, said] = await Promise.all([arrivalsToday(ctx.partnerId), marksToday(ctx.partnerId)])
  const sessions = rows.flatMap((g) => {
    const mine = marked.filter((m) => m.studentEnrollment.classSectionId === g.id)
    const log = logs.find((l) => l.classSectionId === g.id)
    const off = cancelled.some((c) => c.classSectionId === g.id) || (!!log && log.status !== 'HELD')
    const recorded = mine.length > 0 || log?.status === 'HELD'
    const state: TodayState = off ? 'CANCELLED' : recorded ? 'RECORDED' : 'SCHEDULED'
    const licence = !!g.programmeId && coopOf.get(g.programmeId) === 'LICENCE'
    return (slots.get(g.id) ?? []).map((s) => ({
      groupId: g.id, group: `${g.className} ${g.sectionName ?? ''}`.trim(), place: placeName.get(g.campusId) ?? '', time: s.time, state,
      present: mine.length ? mine.filter((m) => PRESENT.includes(m.status)).length : log?.status === 'HELD' ? log.headcount ?? null : null,
      expected: g._count.enrollments || g.unnamedHeadcount || 0,
      trainer: licence ? { en: 'Your teacher', ar: 'مدرّسكم' } : trainerOf(ctx, g.subjectOfferings[0]?.teacher),
      // a licensed programme: their own teacher teaches, so their coordinator records that the session happened
      canRecord: licence && ctx.role !== 'VIEWER' && !ctx.preview && state === 'SCHEDULED',
      arrivedAt: licence ? null : arrived.get(g.id) ?? null,
      said: said.has(g.id) ? (said.get(g.id) ? 'OK' : 'DISPUTE') : null,
      canMark: !licence && state === 'RECORDED' && !said.has(g.id) && ctx.role !== 'VIEWER' && !ctx.preview,
    }))
  }).sort((a, b) => a.time.localeCompare(b.time))
  return { today, sessions }
}

/** Licence only: the partner's coordinator says «today's session happened» (with how many came). */
export async function recordLicenceSession(ctx: PortalCtx, groupId: string, headcount: number | null) {
  if (ctx.preview || ctx.role === 'VIEWER') return { ok: false as const, code: 'FORBIDDEN' }
  const g = await groupInScope(ctx, groupId)
  if (!g?.programmeId) return { ok: false as const, code: 'NOT_FOUND' }
  const prog = await prisma.partnerProgramme.findFirst({ where: { id: g.programmeId, partnerId: ctx.partnerId }, select: { coop: true } })
  if (prog?.coop !== 'LICENCE') return { ok: false as const, code: 'NOT_LICENCE' }
  const today = cairoToday()
  const slots = await slotsOnDate([{ id: g.id, campusId: g.campusId, scheduleSlots: g.scheduleSlots }], today)
  if (!(slots.get(g.id) ?? []).length) return { ok: false as const, code: 'NO_SESSION_TODAY' }
  const day = new Date(`${today}T00:00:00.000Z`)
  const n = headcount != null && Number.isFinite(headcount) ? Math.max(0, Math.min(500, Math.round(headcount))) : null
  const had = await prisma.groupSessionLog.findUnique({ where: { classSectionId_sessionDate: { classSectionId: g.id, sessionDate: day } }, select: { id: true } })
  if (had) return { ok: false as const, code: 'ALREADY' }
  try {
    await prisma.groupSessionLog.create({ data: { classSectionId: g.id, sessionDate: day, status: 'HELD', headcount: n, createdById: ctx.userId, note: 'Recorded by the partner · سجّلها الشريك' } })
  } catch { return { ok: false as const, code: 'ALREADY' } }
  return { ok: true as const }
}

// ── referral ─────────────────────────────────────────────────────────────────
export async function portalReferral(ctx: PortalCtx) {
  if (ctx.demo) return demoReferral()
  if (!ctx.coops.includes('REFERRAL')) return null
  const code = ctx.preview
    ? (await prisma.partner.findUnique({ where: { id: ctx.partnerId }, select: { joinCode: true } }))?.joinCode ?? null
    : await ensureJoinCode(ctx.partnerId)
  const stats = await joinStats(ctx.partnerId)
  // by month, the last 6: how many families used the link (counts only, never who)
  const since = new Date(Date.now() - 183 * DAY)
  const fams = await prisma.guardian.findMany({ where: { partnerId: ctx.partnerId, user: { createdAt: { gte: since } } }, select: { user: { select: { createdAt: true } } } })
  const months = new Map<string, number>()
  for (const f of fams) { const k = f.user.createdAt.toISOString().slice(0, 7); months.set(k, (months.get(k) ?? 0) + 1) }
  return { code, path: code ? `/join/p/${code}` : null, stats, months: [...months.entries()].sort().map(([ym, n]) => ({ ym, n })) }
}

// ── sponsored seats ──────────────────────────────────────────────────────────
export async function portalSeats(ctx: PortalCtx) {
  if (ctx.demo) return demoSeats()
  if (!ctx.coops.includes('SPONSOR')) return null
  const seats = await prisma.partnerSeat.findMany({ where: { partnerId: ctx.partnerId }, orderBy: { createdAt: 'asc' }, select: { studentId: true, fromDate: true, toDate: true, isActive: true } })
  const students = await prisma.student.findMany({
    where: { id: { in: seats.map((s) => s.studentId) } },
    select: { id: true, firstName: true, lastName: true, enrollments: { where: { status: 'ACTIVE' }, select: { id: true, classSection: { select: { className: true, sectionName: true, level: { select: { name: true, subject: { select: { name: true } } } } } } } } },
  })
  const att = await attendanceOf(students.flatMap((s) => s.enrollments.map((e) => e.id)), new Date(Date.now() - 60 * DAY))
  const rows = seats.map((seat, i) => {
    const st = students.find((s) => s.id === seat.studentId)
    let present = 0, total = 0
    for (const e of st?.enrollments ?? []) { const a = att.get(e.id); if (a) { present += a.present; total += a.total } }
    const en = st?.enrollments[0]
    return {
      key: i + 1,
      name: st ? (ctx.switches.noNames ? `طفل ${i + 1}` : shortChildName(st.firstName, st.lastName)) : '—',
      course: en?.classSection.level?.subject?.name ?? null, level: en?.classSection.level?.name ?? null,
      learning: !!en, active: seat.isActive, from: dayOf(seat.fromDate), to: seat.toDate ? dayOf(seat.toDate) : null,
      pct: attendancePct(present, total),
    }
  })
  const act = rows.filter((r) => r.active)
  const pcts = act.map((r) => r.pct).filter((x): x is number => x != null)
  return { rows, numbers: { seats: act.length, learning: act.filter((r) => r.learning).length, attendancePct: pcts.length ? Math.round(pcts.reduce((a, b) => a + b, 0) / pcts.length) : null } }
}

// ── S793: first week ─────────────────────────────────────────────────────────
const AUTO_ACTION: Record<NonNullable<WeekStep['auto']>, string> = { OPENED_GROUPS: 'GROUP', OPENED_TODAY: 'TODAY', ADDED_PERSON: 'ADD_PERSON', OPENED_REFERRAL: 'REFERRAL', OPENED_SEATS: 'SEATS' }
const tickKey = (stepKey: string, userId: string) => `${stepKey.replace('WEEK:', 'W:')}:${userId}`.slice(0, 40)

export async function weekState(ctx: PortalCtx) {
  const steps = weekSteps(ctx.coops, ctx.role)
  if (ctx.preview) return { steps: steps.map((s) => ({ ...s, done: !!ctx.demo && s.key !== 'WEEK:PEOPLE' })) }
  const [ticks, acts] = await Promise.all([
    prisma.partnerSetupCheck.findMany({ where: { partnerId: ctx.partnerId, key: { in: steps.map((s) => tickKey(s.key, ctx.userId)) }, done: true }, select: { key: true } }),
    prisma.partnerPortalLog.findMany({ where: { userId: ctx.userId, action: { in: Object.values(AUTO_ACTION) } }, distinct: ['action'], select: { action: true } }),
  ])
  const ticked = new Set(ticks.map((t) => t.key))
  const did = new Set(acts.map((a) => a.action))
  return { steps: steps.map((s) => ({ ...s, done: ticked.has(tickKey(s.key, ctx.userId)) || (!!s.auto && did.has(AUTO_ACTION[s.auto])) })) }
}

export async function tickWeekStep(ctx: PortalCtx, stepKey: string) {
  if (ctx.preview) return false
  if (!weekSteps(ctx.coops, ctx.role).some((s) => s.key === stepKey)) return false
  const key = tickKey(stepKey, ctx.userId)
  await prisma.partnerSetupCheck.upsert({ where: { partnerId_key: { partnerId: ctx.partnerId, key } }, create: { partnerId: ctx.partnerId, key, done: true, doneById: ctx.userId, doneAt: new Date() }, update: { done: true, doneById: ctx.userId, doneAt: new Date() } })
  return true
}
