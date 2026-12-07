/**
 * 1-ج temporary times for a period (Ramadan) — engine (docs/design-ramadan-schedule.md, owner 7/12).
 * The session maths reads the periods through `groupExceptions` (lib/groups/calendar-exceptions.ts), so the calendar,
 * attendance lists, sessions left, end estimates and instructor schedules all follow them. This file = manage + tell families.
 */
import { prisma } from '@/lib/prisma'
import { cleanSlots, type Slot } from '@/lib/groups/schedule-calendar'
import { pickGroupInstructorOffering } from '@/lib/groups/instructor'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { groupWhere, loadPlaces, allowsCampus } from '@/lib/places/server'
import { notifyFamilies } from '@/lib/notifications/events'
import { cairoToday } from '@/lib/dates/cairo'
import { addDays, missingTimes, noticeStep, timeClashes, type GroupTimesInput, type NoticeStep, type PeriodInput } from './rules'

type Who = { id: string; role: string }
export class PeriodError extends Error { constructor(public code: string, message: string, public status = 400) { super(message) } }

const DAYS_EN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const DAYS_AR = ['الأحد', 'الاثنين', 'الثلاثاء', 'الأربعاء', 'الخميس', 'الجمعة', 'السبت']
const time12 = (t: string, ar = false) => {
  const [h, m] = t.split(':').map(Number)
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? (ar ? 'ص' : 'AM') : (ar ? 'م' : 'PM')}`
}
const fmt = (d: string, ar = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' })
export const timesText = (slots: Slot[], ar = false) => slots.map((s) => `${(ar ? DAYS_AR : DAYS_EN)[s.dayOfWeek]} ${time12(s.time, ar)}`).join(ar ? '، ' : ', ')

/** Periods the person may see: company ones + those of their places. */
export async function listPeriods(user: Who) {
  const pl = await loadPlaces(user)
  const rows = await prisma.schedulePeriod.findMany({
    where: { status: 'ACTIVE', toDate: { gte: addDays(cairoToday(), -30) }, ...(!pl.all && { OR: [{ campusId: null }, { campusId: { in: pl.campusIds } }] }) },
    orderBy: { fromDate: 'asc' },
    include: { _count: { select: { slots: true } } },
  })
  const campus = new Map((await prisma.campus.findMany({ where: { id: { in: rows.map((r) => r.campusId).filter((x): x is string => !!x) } }, select: { id: true, name: true } })).map((c) => [c.id, c.name]))
  return Promise.all(rows.map(async (r) => ({
    ...r, campusName: r.campusId ? campus.get(r.campusId) ?? '' : null,
    groups: (await scopeGroupIds(r.campusId, user)).length, decided: r._count.slots,
  })))
}

async function scopeGroupIds(campusId: string | null, user: Who) {
  const pl = await loadPlaces(user)
  const rows = await prisma.classSection.findMany({
    where: { isActive: true, status: 'ACTIVE', kind: { not: 'RECORDED' }, ...(campusId && { campusId }), ...groupWhere(pl) },
    select: { id: true },
  })
  return rows.map((r) => r.id)
}

/** A period may be made / changed only for a place the person has (company-wide = every place). */
async function assertScope(user: Who, campusId: string | null) {
  const pl = await loadPlaces(user)
  if (campusId ? !allowsCampus(pl, campusId) : !pl.all) throw new PeriodError('FORBIDDEN', 'Only for your own places (a company period needs every place)', 403)
}

async function periodFor(user: Who, id: string) {
  const p = await prisma.schedulePeriod.findUnique({ where: { id } })
  if (!p || p.status !== 'ACTIVE') throw new PeriodError('NOT_FOUND', 'Period not found', 404)
  await assertScope(user, p.campusId)
  return p
}

/**
 * Two ACTIVE periods of the SAME scope (both company, or the same branch) may not share a day: the families would get two sets
 * of messages and a group two sets of times. A branch period inside a company one is allowed on purpose (the branch wins).
 */
async function assertNoOverlap(campusId: string | null, fromDate: string, toDate: string, exceptId?: string) {
  const other = await prisma.schedulePeriod.findFirst({
    where: { status: 'ACTIVE', campusId, fromDate: { lte: toDate }, toDate: { gte: fromDate }, ...(exceptId && { id: { not: exceptId } }) },
    select: { name: true, fromDate: true, toDate: true },
  })
  if (other) throw new PeriodError('OVERLAP', `These dates overlap «${other.name}» (${other.fromDate} → ${other.toDate}) · التواريخ دي داخلة في «${other.name}» (${other.fromDate} ← ${other.toDate}) — غيّر التواريخ أو عدّل الفترة دي`, 409)
}

export async function createPeriod(user: Who, v: PeriodInput) {
  await assertScope(user, v.campusId ?? null)
  if (v.toDate! < cairoToday()) throw new PeriodError('PAST', 'The period is already over')
  await assertNoOverlap(v.campusId ?? null, v.fromDate!, v.toDate!)
  return prisma.schedulePeriod.create({ data: { name: v.name!, fromDate: v.fromDate!, toDate: v.toDate!, campusId: v.campusId ?? null, noticeDays: v.noticeDays ?? 5, createdById: user.id } })
}

export async function updatePeriod(user: Who, id: string, v: PeriodInput) {
  const p = await periodFor(user, id)
  if (v.toDate! < cairoToday()) throw new PeriodError('PAST', 'The new dates are already over · التواريخ الجديدة عدّت خلاص')
  await assertNoOverlap(p.campusId, v.fromDate!, v.toDate!, id)
  // a new start date → the families are told again
  const moved = p.fromDate !== v.fromDate || p.toDate !== v.toDate
  return prisma.schedulePeriod.update({ where: { id }, data: { name: v.name!, fromDate: v.fromDate!, toDate: v.toDate!, noticeDays: v.noticeDays ?? p.noticeDays, ...(moved && { noticeSentAt: null, dayBeforeSentAt: null, endSentAt: null }) } })
}

/** Cancel: the groups go back to their normal times at once; families already told get «cancelled». */
export async function cancelPeriod(user: Who, id: string) {
  const p = await periodFor(user, id)
  await prisma.schedulePeriod.update({ where: { id }, data: { status: 'CANCELLED' } })
  // a period that is already over is only taken off the list — telling families «cancelled» after it ended would confuse them
  if ((p.noticeSentAt || p.dayBeforeSentAt) && p.toDate >= cairoToday()) {
    const rows = await prisma.schedulePeriodSlot.findMany({ where: { periodId: id }, select: { classSectionId: true } })
    await tellGroups(p, rows.map((r) => r.classSectionId), 'CANCELLED')
  }
}

/** The period page: every running group of its scope — normal times, period times, instructor, way (branch / online). */
export async function periodDetail(user: Who, id: string) {
  const p = await periodFor(user, id)
  const pl = await loadPlaces(user)
  const year = (await getActiveAcademicYear())?.id
  const [groups, set] = await Promise.all([
    prisma.classSection.findMany({
      where: { isActive: true, status: 'ACTIVE', kind: { not: 'RECORDED' }, ...(p.campusId && { campusId: p.campusId }), ...groupWhere(pl) },
      select: {
        id: true, className: true, sectionName: true, scheduleSlots: true, sessionMinutes: true, campus: { select: { id: true, name: true } }, level: { select: { subjectId: true } },
        subjectOfferings: { select: { subjectId: true, academicYearId: true, teacherId: true, createdAt: true, teacher: { select: { id: true, firstName: true, lastName: true } } } },
        _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
      },
      orderBy: [{ campusId: 'asc' }, { className: 'asc' }],
    }),
    prisma.schedulePeriodSlot.findMany({ where: { periodId: id } }),
  ])
  const mine = new Map(set.map((s) => [s.classSectionId, s]))
  // the session length (group, else the company default) → the screen shows «until HH:MM» next to each time
  const { getRoomsSettings } = await import('@/lib/rooms/engine')
  const defaultMinutes = (await getRoomsSettings()).sessionMinutes
  const rows = groups.map((g) => {
    const normal = cleanSlots(g.scheduleSlots)
    const t = pickGroupInstructorOffering(g.subjectOfferings, g.level?.subjectId, year)?.teacher ?? null
    const s = mine.get(g.id)
    return {
      id: g.id, name: `${g.className} ${g.sectionName}`.trim(), campus: g.campus, students: g._count.enrollments, minutes: g.sessionMinutes ?? defaultMinutes,
      teacher: t ? { id: t.id, name: `${t.firstName} ${t.lastName}` } : null,
      online: normal.length > 0 && normal.every((x) => x.mode === 'ONLINE'),
      normal, decided: !!s, off: !!s?.off, slots: s ? (s.off ? [] : cleanSlots(s.slots)) : normal,
    }
  })
  const clashes = timeClashes(rows.filter((r) => r.decided && !r.off).map((r) => ({ groupId: r.id, teacherId: r.teacher?.id ?? null, slots: r.slots })))
  return { period: p, groups: rows, clashes, missing: missingTimes(rows.map((r) => r.id), new Set(set.map((s) => s.classSectionId))).length }
}

/** Save the period times of some groups (one row per group). Clashes are returned, not refused (the manager decides). */
export async function saveTimes(user: Who, id: string, input: GroupTimesInput) {
  const rows = input.map((r) => ({ classSectionId: r.classSectionId!, off: !!r.off, slots: cleanSlots(r.slots ?? []) }))
  const p = await periodFor(user, id)
  const pl = await loadPlaces(user)
  const allowed = new Set((await prisma.classSection.findMany({
    where: { id: { in: rows.map((r) => r.classSectionId) }, ...(p.campusId && { campusId: p.campusId }), ...groupWhere(pl) }, select: { id: true },
  })).map((g) => g.id))
  const bad = rows.filter((r) => !allowed.has(r.classSectionId))
  if (bad.length) throw new PeriodError('GROUP_OUTSIDE', 'A group is outside this period or your places', 403)
  await prisma.$transaction(rows.map((r) => prisma.schedulePeriodSlot.upsert({
    where: { periodId_classSectionId: { periodId: id, classSectionId: r.classSectionId } },
    create: { periodId: id, classSectionId: r.classSectionId, off: r.off, slots: r.off ? [] : cleanSlots(r.slots) as object[] },
    update: { off: r.off, slots: r.off ? [] : cleanSlots(r.slots) as object[] },
  })))
  return periodDetail(user, id)
}

/** «Go back to the normal times» for one group in this period. */
export async function clearTimes(user: Who, id: string, classSectionId: string) {
  await periodFor(user, id)
  await prisma.schedulePeriodSlot.deleteMany({ where: { periodId: id, classSectionId } })
}

type Step = NoticeStep | 'CANCELLED' | 'NOW'
/** Tell the families of these groups (one message per group: its period times or «no sessions», and when the normal times return). */
async function tellGroups(p: { id: string; name: string; fromDate: string; toDate: string }, groupIds: string[], step: Step) {
  if (!groupIds.length) return 0
  const [groups, set, enr] = await Promise.all([
    prisma.classSection.findMany({ where: { id: { in: groupIds } }, select: { id: true, className: true, sectionName: true, scheduleSlots: true } }),
    prisma.schedulePeriodSlot.findMany({ where: { periodId: p.id, classSectionId: { in: groupIds } }, select: { classSectionId: true, off: true, slots: true } }),
    prisma.studentEnrollment.findMany({ where: { classSectionId: { in: groupIds }, status: 'ACTIVE' }, select: { classSectionId: true, studentId: true } }),
  ])
  const back = addDays(p.toDate, 1)
  let sent = 0
  for (const g of groups) {
    const s = set.find((x) => x.classSectionId === g.id)
    const ids = enr.filter((e) => e.classSectionId === g.id).map((e) => e.studentId)
    const label = `${g.className} ${g.sectionName}`.trim()
    const normal = cleanSlots(g.scheduleSlots)
    const temp = s && !s.off ? cleanSlots(s.slots) : []
    const when = `${fmt(p.fromDate)} – ${fmt(p.toDate)}`
    const whenAr = `من ${fmt(p.fromDate, true)} لحد ${fmt(p.toDate, true)}`
    const msg = step === 'END'
      ? { en: `${p.name} is over: ${label} is back to its normal times (${timesText(normal)}).`, ar: `${p.name} خلصت: ${label} رجع لمواعيده العادية (${timesText(normal, true)}).` }
      : step === 'CANCELLED'
        ? { en: `The ${p.name} times are cancelled: ${label} keeps its normal times (${timesText(normal)}).`, ar: `مواعيد ${p.name} اتلغت: ${label} مكمّل بمواعيده العادية (${timesText(normal, true)}).` }
        : s?.off
          ? { en: `${p.name} (${when}): no ${label} sessions. The normal times (${timesText(normal)}) are back on ${fmt(back)}.`, ar: `${p.name} (${whenAr}): مفيش حصص لـ ${label}. المواعيد العادية (${timesText(normal, true)}) بترجع يوم ${fmt(back, true)}.` }
          : { en: `${p.name} (${when}): ${label} sessions will be ${timesText(temp)}. The normal times are back on ${fmt(back)}.`, ar: `${p.name} (${whenAr}): حصص ${label} هتبقى ${timesText(temp, true)}. المواعيد العادية بترجع يوم ${fmt(back, true)}.` }
    const title = step === 'DAY_BEFORE' ? { en: `Tomorrow: ${p.name} times`, ar: `من بكرة: مواعيد ${p.name}` } : step === 'END' ? { en: 'Back to the normal times', ar: 'رجعنا للمواعيد العادية' } : { en: `${p.name} times`, ar: `مواعيد ${p.name}` }
    sent += await notifyFamilies(ids, 'SCHEDULE_PERIOD', () => ({ title: title.en, message: msg.en, titleAr: title.ar, messageAr: msg.ar, relatedId: g.id }), { includeStudent: true })
  }
  return sent
}

/** «Save and tell the families» now (the decided groups only); the daily job still sends the day-before and end messages. */
export async function notifyNow(user: Who, id: string) {
  const p = await periodFor(user, id)
  const rows = await prisma.schedulePeriodSlot.findMany({ where: { periodId: id }, select: { classSectionId: true } })
  if (!rows.length) throw new PeriodError('NOTHING_SET', 'Set the times of at least one group first')
  const sent = await tellGroups(p, rows.map((r) => r.classSectionId), 'NOW')
  await prisma.schedulePeriod.update({ where: { id }, data: { noticeSentAt: new Date() } })
  return { groups: rows.length, sent }
}

/** Daily job: N days before (unless sent by hand), the day before, and «back to normal» the day after the end. */
export async function periodsDailyJob(today = cairoToday()) {
  const rows = await prisma.schedulePeriod.findMany({ where: { status: 'ACTIVE', toDate: { gte: addDays(today, -8) }, fromDate: { lte: addDays(today, 31) } } })
  let sent = 0
  for (const p of rows) {
    const step = noticeStep(p, today)
    if (!step) continue
    // claim first, so two runs at the same time never send twice
    const field = step === 'BEFORE' ? 'noticeSentAt' : step === 'DAY_BEFORE' ? 'dayBeforeSentAt' : 'endSentAt'
    const claimed = await prisma.schedulePeriod.updateMany({ where: { id: p.id, [field]: null }, data: { [field]: new Date() } })
    if (!claimed.count) continue
    const ids = (await prisma.schedulePeriodSlot.findMany({ where: { periodId: p.id }, select: { classSectionId: true } })).map((r) => r.classSectionId)
    sent += await tellGroups(p, ids, step)
  }
  return { periods: rows.length, sent }
}

/** «Your work today»: groups still without period times when a period starts within 7 days. */
export async function groupsWithoutPeriodTimes(user: Who) {
  const today = cairoToday()
  const pl = await loadPlaces(user)
  const periods = await prisma.schedulePeriod.findMany({
    where: { status: 'ACTIVE', fromDate: { lte: addDays(today, 7) }, toDate: { gte: today }, ...(!pl.all && { OR: [{ campusId: null }, { campusId: { in: pl.campusIds } }] }) },
    select: { id: true, campusId: true },
  })
  let n = 0
  for (const p of periods) {
    const ids = await scopeGroupIds(p.campusId, user)
    const decided = new Set((await prisma.schedulePeriodSlot.findMany({ where: { periodId: p.id }, select: { classSectionId: true } })).map((r) => r.classSectionId))
    n += missingTimes(ids, decided).length
  }
  return n
}
