/**
 * Incomplete group at month end (owner 13/12, docs/design-incomplete-groups.md) — server only. Pure rules: gathering-rules.ts.
 *
 *   openGathering()    — called by the monthly move when the continuing students are under the minimum. HOLD: the families
 *                        keep the seat and NO invoice is made. RUN: one seat missing, the month starts and we fill it.
 *   fillGathering()    — the empty seats are offered to the waiting list, oldest first, N hours each.
 *   answerOffer()      — the family (or staff on the phone) takes or leaves the seat.
 *   settleGathering()  — the minimum is reached: invoices come out and the normal «group is complete» step runs.
 *   gatheringSweep()   — daily + at most every 10 minutes: ended offers go to the next family, the wait that ended goes
 *                        to the managers, a day later to the admins.
 *   atRiskGroups()     — early alert: running groups whose answers already say the next month will miss students.
 */

import { placeEntry } from '@/lib/waiting/engine'
import { answerSeat, busyChildren, giveSeatTo, openSeatOffers, siblingsFor, WaitingError } from '@/lib/waiting/offers'
import type { SeatAnswer } from '@/lib/waiting/family-rules'
import { TURN_ORDER } from '@/lib/waiting/rules'
import { prisma } from '@/lib/prisma'
import { addDays, cairoToday, cairoYmd, ymdKey } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { forChild, managerUserIds, notifyFamilies, notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { requestPlaces } from '@/lib/places/server'
import { policyForGroup } from './entry'
import { getNextStep } from './next-step'
import { compactSlots, type Slot } from './slot-text'
import { cycleProgress, getRenewalSettings } from './renewal'
import { GATHER_DEFAULTS, monthEndPlan, riskOf, waitStage, whoToAsk, type GatherSettings, type MonthEndPlan } from './gathering-rules'
import { refusedTime, type VoteAnswer, type VoteOption, type VoteSlot } from './gather-join-rules'

export class GatherError extends Error {
  constructor(public code: string, message: string, public status = 400) { super(message) }
}

const H = 3_600_000
const DAYS = { en: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'], ar: ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'] }
const SETTING = 'groups.gathering'
const IN_GROUP = ['ACTIVE', 'AWAITING_PAYMENT'] as const

export const gatherSettings = async (): Promise<GatherSettings> => ({ ...GATHER_DEFAULTS, ...(await getSetting<Partial<GatherSettings>>(SETTING, GATHER_DEFAULTS)) })
export const saveGatherSettings = (v: GatherSettings, userId: string) => setSetting(SETTING, v, userId)

export const groupLabel = (g: { className: string; sectionName: string | null } | null) => (g ? `${g.className} ${g.sectionName ?? ''}`.trim() : '')
const dayText = (d: string, ar: boolean) => new Date(`${d}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })

/** Name + parent + phone of these students, for the staff who call them. */
export const peopleOf = async (ids: string[]) => ((await prisma.student.findMany({ where: { id: { in: ids } }, select: person, orderBy: { firstName: 'asc' } })) as unknown as PersonRow[]).map(asPerson)

/** A group's weekly times in a few words (notifications). */
export const slotsText = (slots: unknown, ar: boolean) => compactSlots((slots ?? null) as Slot[] | null, (d) => DAYS[ar ? 'ar' : 'en'][d], ar)

export const studentsIn = async (groupId: string) =>
  (await prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: { in: [...IN_GROUP] } }, select: { studentId: true } })).map((e) => e.studentId)

/** True while the group waits to be complete: nobody is billed and nobody is asked to pay. */
export async function isHeld(groupId: string): Promise<boolean> {
  return (await prisma.groupGathering.count({ where: { groupId, status: 'OPEN', held: true } })) > 0
}

/** What the monthly move should do with this group (its own minimum follows it to the next month). */
export async function planMonthEnd(groupId: string, count: number, unnamedHeadcount: number | null): Promise<{ plan: MonthEndPlan; min: number | null }> {
  if (unnamedHeadcount) return { plan: 'NORMAL', min: null } // a class without names is counted by its headcount
  const [p, s] = await Promise.all([policyForGroup(groupId), gatherSettings()])
  if (p.kind !== 'GROUP') return { plan: 'NORMAL', min: null }
  return { plan: monthEndPlan({ on: s.on, min: p.minStudents, count, runIfMissing: s.runIfMissing }), min: p.minStudents }
}

/** Opens the gathering for the NEW group. Called before any invoice is made. */
export async function openGathering(i: { groupId: string; campusId: string; levelId: string; min: number; count: number; plan: 'RUN' | 'HOLD' }) {
  const s = await gatherSettings()
  const waitUntil = ymdKey(addDays(cairoYmd(), s.maxWaitDays))
  const row = await prisma.groupGathering.create({
    data: { groupId: i.groupId, campusId: i.campusId, levelId: i.levelId, minStudents: i.min, startCount: i.count, held: i.plan === 'HOLD', waitUntil },
  })
  // one seat missing: the month runs below its minimum on purpose
  if (i.plan === 'RUN') await prisma.classSection.update({ where: { id: i.groupId }, data: { startForced: true, startConfirmedAt: new Date() } })
  return row
}

/** After the move: ask the waiting list and tell the families + the office. Never throws. */
export async function announceGathering(groupId: string) {
  try {
    const t = await prisma.groupGathering.findUnique({ where: { groupId } })
    if (!t || t.status !== 'OPEN') return
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true, campusId: true } })
    const name = groupLabel(g)
    const { offered } = await fillGathering(groupId)
    if (t.held) {
      await notifyFamilies(await studentsIn(groupId), 'GROUP_GATHERING', (st) => ({
        title: `${st.firstName}'s seat is kept — we are completing the group`, message: `${name}: ${t.startCount} of ${t.minStudents} so far. There is no invoice until it starts. You will hear from us by ${dayText(t.waitUntil, false)} at the latest.`,
        titleAr: `مكان ${st.firstName} محفوظ، وبنكمّل الجروب`, messageAr: `${name}: ${t.startCount} من ${t.minStudents} لحد دلوقتي. مفيش فاتورة لحد ما يبدأ. وهنرد عليك بحد أقصى ${dayText(t.waitUntil, true)}.`, relatedId: groupId,
      }))
    }
    const missing = t.minStudents - t.startCount
    await notifyUsers(await usersWithPermission('group_gathering', 'read', t.campusId), 'GROUP_GATHERING_STAFF', {
      title: `${name}: ${missing} missing for next month`, titleAr: `${name}: ناقصه ${missing} للشهر الجاي`,
      message: `${t.held ? 'It waits with no invoices.' : 'It starts, and the seat is being filled.'} Seats offered to the waiting list: ${offered}.`,
      messageAr: `${t.held ? 'الجروب مستني ومن غير فواتير.' : 'الجروب هيبدأ، والمكان بيتملي.'} اتعرض على قايمة الانتظار: ${offered}.`, relatedId: groupId,
    })
  } catch (e) {
    console.error('[GATHERING_ANNOUNCE]', groupId, e)
  }
}

// ── filling ──────────────────────────────────────────────────────────────────

/** The month before this one (its own queue counts first-hand: families who waited for that group). */
const previousOf = async (groupId: string) => (await prisma.groupCycleLog.findFirst({ where: { newClassSectionId: groupId }, orderBy: { completedAt: 'desc' }, select: { classSectionId: true } }))?.classSectionId ?? null

async function queueFor(t: { groupId: string; levelId: string; campusId: string }) {
  const prev = await previousOf(t.groupId)
  return prisma.waitingListEntry.findMany({
    where: { status: 'WAITING', levelId: t.levelId, campusId: t.campusId, OR: [{ classSectionId: null }, { classSectionId: { in: [t.groupId, ...(prev ? [prev] : [])] } }] },
    select: { id: true, studentId: true, createdAt: true, priority: true }, orderBy: TURN_ORDER, take: 100,
  })
}

/** The families who said in this group's vote that the time does not suit: the same seat is not offered to them again. */
async function refusedThisTime(groupId: string, slots: VoteSlot[]) {
  const votes = await prisma.groupGathering.findMany({ where: { OR: [{ groupId }, { joinGroupId: groupId }], voteClosedAt: { not: null } }, select: { id: true, options: true } })
  if (!votes.length) return []
  const answers = await prisma.gatherAnswer.findMany({ where: { gatheringId: { in: votes.map((v) => v.id) } } })
  return refusedTime(votes.map((v) => ({ options: (v.options ?? []) as unknown as VoteOption[], answers: answers.filter((a) => a.gatheringId === v.id) as unknown as VoteAnswer[] })), slots)
}

/** Offers the empty seats to the next waiting families. */
export async function fillGathering(groupId: string): Promise<{ offered: number }> {
  const t = await prisma.groupGathering.findUnique({ where: { groupId } })
  if (!t || t.status !== 'OPEN' || t.joinGroupId) return { offered: 0 } // it joins another group: that one fills
  const now = new Date()
  const [inGroup, offers, queue, s, g] = await Promise.all([
    studentsIn(groupId), prisma.gatherOffer.findMany({ where: { gatheringId: t.id }, select: { entryId: true, status: true, offerUntil: true } }), queueFor(t), gatherSettings(),
    prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true, scheduleSlots: true } }),
  ])
  // a child with an open offer (another incomplete group, or a freed seat in a full one) is not asked twice at the same time,
  // nor one who already studies this level
  const busy = [...(await busyChildren(queue.map((q) => q.studentId), t.levelId))]
  // the students of groups that join this one fill seats too
  const joining = (await Promise.all((await prisma.groupGathering.findMany({ where: { joinGroupId: groupId, status: 'OPEN' }, select: { groupId: true } })).map((j) => studentsIn(j.groupId)))).flat().length
  const refused = await refusedThisTime(groupId, (g?.scheduleSlots ?? []) as unknown as VoteSlot[])
  const next = whoToAsk(queue, { missing: t.minStudents - inGroup.length - joining, openOffers: offers.filter((o) => o.status === 'OFFERED' && o.offerUntil > now).length, asked: offers.map((o) => o.entryId), inGroup: [...inGroup, ...busy, ...refused] })
  if (!next.length) return { offered: 0 }
  const until = new Date(now.getTime() + s.offerHours * H)
  const made = []
  for (const e of next) {
    // unique (gathering, entry): two runs at the same moment ask once
    const o = await prisma.gatherOffer.create({ data: { gatheringId: t.id, groupId, entryId: e.id, studentId: e.studentId, offerUntil: until } }).catch(() => null)
    if (o) made.push(o.studentId)
  }
  const time = (ar: boolean) => slotsText(g?.scheduleSlots, ar)
  const when = (ar: boolean) => until.toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  await notifyFamilies(made, 'GROUP_GATHERING', (st) => ({
    title: `A seat for ${st.firstName} in ${groupLabel(g)}`, message: `${time(false)}. It is kept for you until ${when(false)}: answer on your home page.`.replace(/^\. /, ''),
    titleAr: `فيه مكان لـ ${st.firstName} في ${groupLabel(g)}`, messageAr: `${time(true)}. محجوز ليك لحد ${when(true)}: رد من صفحتك الرئيسية.`.replace(/^\. /, ''), relatedId: groupId,
  }))
  return { offered: made.length }
}

/** The family or staff (phone) answers a seat offer. `students` = the children this person may answer for (null = staff). */
export async function answerOffer(i: Partial<SeatAnswer> & { userId: string; students: string[] | null }) {
  // a seat freed in a full group (lib/waiting/offers.ts): the same card, the same answer
  if (i.offerId?.startsWith('w:')) {
    try {
      const entryId = i.offerId.slice(2)
      if (!i.take && i.no === 'NOT_INTERESTED' && i.students) {
        await (await import('@/lib/waiting/family')).leaveWait({ entryId, reason: 'NOT_INTERESTED', userId: i.userId, students: i.students })
        return { joined: false }
      }
      const given = i.take && i.forStudentId && i.students ? await giveSeatTo({ entryId, studentId: i.forStudentId, userId: i.userId, students: i.students }) : entryId
      return await answerSeat({ entryId: given, take: !!i.take, userId: i.userId, students: i.students })
    } catch (e) {
      throw e instanceof WaitingError ? new GatherError(e.code, e.message, e.status) : e
    }
  }
  const o = await prisma.gatherOffer.findUnique({ where: { id: i.offerId } })
  if (!o || (i.students && !i.students.includes(o.studentId))) throw new GatherError('NOT_FOUND', 'Offer not found · العرض مش موجود', 404)
  const ended = () => new GatherError('NO_OFFER', 'This seat offer has ended · عرض المكان ده خلص', 409)
  const now = new Date()
  if (o.status !== 'OFFERED' || o.offerUntil <= now) throw ended()
  const claim = async (status: 'ACCEPTED' | 'DECLINED') => {
    const c = await prisma.gatherOffer.updateMany({ where: { id: o.id, status: 'OFFERED', offerUntil: { gt: now } }, data: { status, answeredAt: now, answeredById: i.userId } })
    if (!c.count) throw ended()
  }
  if (!i.take) {
    await claim('DECLINED')
    await fillGathering(o.groupId)
    if (i.no === 'NOT_INTERESTED') {
      const g = await prisma.classSection.findUnique({ where: { id: o.groupId }, select: { levelId: true } })
      if (g?.levelId) await (await import('@/lib/waiting/family')).leaveLevel({ studentId: o.studentId, levelId: g.levelId }, 'NOT_INTERESTED', i.userId)
    }
    return { joined: false }
  }
  const { groupSeats, withSeatLock } = await import('./capacity')
  await withSeatLock(o.groupId, async () => {
    const g = await prisma.classSection.findUnique({ where: { id: o.groupId }, select: { status: true, cancelledAt: true } })
    // his own kept seat is in the count
    const seats = await groupSeats(o.groupId)
    if (g?.status !== 'ACTIVE' || g.cancelledAt || (seats.max != null && seats.count > seats.max)) throw ended()
    await claim('ACCEPTED')
    await enrol(o)
  })
  const { generateMissingCycleInvoices } = await import('./generate-invoices')
  await generateMissingCycleInvoices(o.groupId, i.userId, o.studentId) // makes nothing while the group is held
  await (await import('./entry')).holdUntilPaid(o.studentId, o.groupId).catch((e) => console.error('[GATHERING] hold until paid', e))
  await (await import('./start')).checkReady(o.groupId)
  await settleGathering(o.groupId)
  return { joined: true }
}

/** Puts the student in the group (again, if the student was in it before). */
export async function seatStudent(studentId: string, groupId: string) {
  const old = await prisma.studentEnrollment.findFirst({ where: { studentId, classSectionId: groupId }, select: { id: true } })
  if (old) await prisma.studentEnrollment.update({ where: { id: old.id }, data: { status: 'ACTIVE', withdrawalReason: null } })
  else {
    const { getActiveAcademicYear } = await import('@/lib/academic/engine')
    const { createYearEnrollmentForStudent } = await import('@/lib/academic/enrollment')
    const year = await getActiveAcademicYear()
    if (!year) throw new GatherError('NO_YEAR', 'No active academic year · مفيش سنة دراسية', 409)
    const reg = (await prisma.student.findUnique({ where: { id: studentId }, select: { registrationNumber: true } }))!.registrationNumber
    await createYearEnrollmentForStudent({ studentId, academicYearId: year.id, classSectionId: groupId, rollNumber: reg.replace(/\//g, '-') })
  }
}

async function enrol(o: { studentId: string; groupId: string; entryId: string }) {
  await seatStudent(o.studentId, o.groupId)
  await placeEntry(o.entryId, o.groupId, null)
  // a booking that was waiting for a place follows the child into the group (the bookings sweep attaches its invoice)
  await (await import('@/lib/bookings/quote')).forgetQuote({ waitingEntryId: o.entryId, status: 'WAITING' }, o.groupId)
  await prisma.courseBooking.updateMany({ where: { waitingEntryId: o.entryId, status: 'WAITING' }, data: { status: 'HOLD', classSectionId: o.groupId, waitingEntryId: null } })
}

// ── closing ──────────────────────────────────────────────────────────────────

export type Outcome = 'FILLED' | 'COMBINED' | 'STARTED_ANYWAY' | 'MERGED' | 'CANCELLED'

/**
 * Ends the gathering once. FILLED / COMBINED / STARTED_ANYWAY release the invoices the families did not get while waiting.
 * Returns false when it was not open (or another run closed it first).
 */
export async function closeGathering(groupId: string, outcome: Outcome): Promise<boolean> {
  const t = await prisma.groupGathering.findUnique({ where: { groupId } })
  if (!t || t.status !== 'OPEN') return false
  const c = await prisma.groupGathering.updateMany({ where: { id: t.id, status: 'OPEN' }, data: { status: 'DONE', outcome, closedAt: new Date() } })
  if (!c.count) return false
  await prisma.gatherOffer.updateMany({ where: { gatheringId: t.id, status: 'OFFERED' }, data: { status: 'CLOSED' } })
  // a group that is closed (cancelled, or joined another one) is never billed: its students are billed where they go
  const closed = await prisma.classSection.count({ where: { id: groupId, cancelledAt: { not: null } } })
  if (t.held && !closed) await releaseInvoices(groupId)
  return true
}

async function releaseInvoices(groupId: string) {
  // the «by this date» of the wait is not the start: the first session is the next weekly slot
  await prisma.classSection.update({ where: { id: groupId }, data: { expectedStartDate: null } })
  const admin = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true } })
  if (admin) await (await import('./generate-invoices')).generateMissingCycleInvoices(groupId, admin.id)
}

/** The wait ends but a seat is still missing (RUN): the month starts, invoices come out, and the seat keeps being offered. */
export async function runWhileFilling(groupId: string) {
  const c = await prisma.groupGathering.updateMany({ where: { groupId, status: 'OPEN', held: true }, data: { held: false, dueAt: null, escalatedAt: null } })
  if (!c.count) return
  await prisma.classSection.update({ where: { id: groupId }, data: { startForced: true, startConfirmedAt: new Date() } })
  await releaseInvoices(groupId)
  await fillGathering(groupId)
}

/** Closes the gathering when the minimum is reached. Safe to call after any change of the group's students. */
export async function settleGathering(groupId: string): Promise<boolean> {
  const t = await prisma.groupGathering.findUnique({ where: { groupId }, select: { status: true, minStudents: true, joinGroupId: true, voteUntil: true, voteClosedAt: true } })
  if (!t || t.status !== 'OPEN') return false
  // families are choosing the time, or another group is about to join: the month starts after that
  if (t.joinGroupId || (t.voteUntil && !t.voteClosedAt) || (await prisma.groupGathering.count({ where: { joinGroupId: groupId, status: 'OPEN' } }))) return false
  if ((await studentsIn(groupId)).length < t.minStudents) return false
  return closeGathering(groupId, t.voteClosedAt ? 'COMBINED' : 'FILLED')
}

/** The wait was moved to another day by staff (postpone). */
export async function extendWait(groupId: string, until: string) {
  await prisma.groupGathering.updateMany({ where: { groupId, status: 'OPEN' }, data: { waitUntil: until, dueAt: null, escalatedAt: null } })
}

// ── the daily sweep ──────────────────────────────────────────────────────────

export async function gatheringSweep(now = new Date()) {
  const today = cairoToday(now)
  await (await import('./gather-join')).joinSweep(now)
  const open = await prisma.groupGathering.findMany({ where: { status: 'OPEN' }, take: 300 })
  const out = { expired: 0, offered: 0, filled: 0, due: 0, escalated: 0 }
  for (const t of open) {
    try {
      const g = await prisma.classSection.findUnique({ where: { id: t.groupId }, select: { className: true, sectionName: true, status: true, cancelledAt: true } })
      if (!g || g.status !== 'ACTIVE' || g.cancelledAt) { await closeGathering(t.groupId, 'CANCELLED'); continue }
      out.expired += (await prisma.gatherOffer.updateMany({ where: { gatheringId: t.id, status: 'OFFERED', offerUntil: { lte: now } }, data: { status: 'EXPIRED' } })).count
      if ((await studentsIn(t.groupId)).length >= t.minStudents) {
        await (await import('./start')).checkReady(t.groupId)
        if (await settleGathering(t.groupId) || !(await prisma.groupGathering.count({ where: { id: t.id, status: 'OPEN' } }))) out.filled++
        continue
      }
      out.offered += (await fillGathering(t.groupId)).offered
      if (!t.held) { if (today > t.waitUntil) await closeGathering(t.groupId, t.voteClosedAt ? 'COMBINED' : 'STARTED_ANYWAY'); continue } // it runs already: stop looking
      if (t.voteUntil && !t.voteClosedAt) continue // the families are answering
      const stage = waitStage(today, t.waitUntil)
      const name = groupLabel(g)
      if (stage !== 'WAIT' && !t.dueAt) {
        await prisma.groupGathering.update({ where: { id: t.id }, data: { dueAt: now } })
        await notifyUsers(await usersWithPermission('group_start', 'delete', t.campusId), 'GROUP_GATHERING_STAFF', {
          title: `${name}: the wait ended — decide today`, message: 'Start with this number, join another group, wait a few more days or cancel.',
          titleAr: `${name}: مدة الانتظار خلصت، محتاج قرارك النهارده`, messageAr: 'ابدأ بالعدد ده، أو ادمجه في جروب تاني، أو استنى كام يوم، أو الغيه.', relatedId: t.groupId,
        })
        await notifyFamilies(await studentsIn(t.groupId), 'GROUP_GATHERING', (st) => ({
          title: `${name}: our answer reaches you very soon`, message: `${st.firstName}'s seat is still kept and nothing is due.`,
          titleAr: `${name}: ردنا هيوصلك قريب جدًا`, messageAr: `مكان ${st.firstName} لسه محفوظ، ومفيش حاجة مطلوبة منك.`, relatedId: t.groupId,
        }))
        out.due++
      } else if (stage === 'LATE' && t.dueAt && !t.escalatedAt) {
        await prisma.groupGathering.update({ where: { id: t.id }, data: { escalatedAt: now } })
        await notifyUsers(await managerUserIds(null), 'GROUP_GATHERING_STAFF', {
          title: `${name}: families still wait for a decision`, message: `The wait ended on ${dayText(t.waitUntil, false)}.`,
          titleAr: `${name}: الأهالي لسه مستنيين قرار`, messageAr: `مدة الانتظار خلصت ${dayText(t.waitUntil, true)}.`, relatedId: t.groupId,
        })
        out.escalated++
      }
    } catch (e) {
      console.error('[GATHERING_SWEEP]', t.groupId, e)
    }
  }
  return out
}

let lastRun = 0
/** From the «your work today» counters: at most every 10 minutes per server (an ended offer moves on without waiting for the night). */
export async function gatheringThrottled() {
  if (Date.now() - lastRun < 10 * 60_000) return
  lastRun = Date.now()
  await gatheringSweep().catch((e) => console.warn('[GATHERING]', e))
}

// ── for the screens ──────────────────────────────────────────────────────────

const person = { id: true, firstName: true, lastName: true, phoneNumber: true, guardians: { select: { firstName: true, lastName: true, phoneNumber: true }, take: 1 } } as const
type PersonRow = { id: string; firstName: string; lastName: string; phoneNumber: string; guardians: { firstName: string; lastName: string | null; phoneNumber: string }[] }
const asPerson = (s: PersonRow) => ({ studentId: s.id, name: `${s.firstName} ${s.lastName}`.trim(), parent: s.guardians[0] ? `${s.guardians[0].firstName} ${s.guardians[0].lastName ?? ''}`.trim() : null, phone: s.guardians[0]?.phoneNumber || s.phoneNumber || null })

/** Students who stopped in this level and place during the last year: a call, not an automatic message. */
export async function formerStudents(levelId: string, campusId: string) {
  const since = new Date(Date.now() - 365 * 24 * H)
  const rows = await prisma.student.findMany({
    where: {
      enrollments: { some: { classSection: { levelId, campusId, kind: 'GROUP' }, attendanceRecords: { some: { attendanceDate: { gte: since } } } }, none: { status: { in: [...IN_GROUP] } } },
      NOT: { enrollments: { some: { classSection: { levelId }, levelResults: { some: { passed: true } } } } }, // finished the level: no seat to offer
      waitingListEntries: { none: { status: 'WAITING', levelId } },
    },
    select: person, orderBy: { updatedAt: 'desc' }, take: 15,
  })
  return (rows as unknown as PersonRow[]).map(asPerson)
}

/** The gathering part of one row of «incomplete groups». */
export async function gatheringView(groupId: string) {
  const t = await prisma.groupGathering.findUnique({ where: { groupId } })
  if (!t || t.status !== 'OPEN') return null
  const offers = await prisma.gatherOffer.findMany({ where: { gatheringId: t.id }, orderBy: { createdAt: 'asc' } })
  const people = new Map((await prisma.student.findMany({ where: { id: { in: offers.map((o) => o.studentId) } }, select: person })).map((s) => [s.id, asPerson(s)]))
  const now = new Date()
  return {
    held: t.held, waitUntil: t.waitUntil, stage: waitStage(cairoToday(), t.waitUntil),
    offers: offers.map((o) => ({ id: o.id, status: o.status === 'OFFERED' && o.offerUntil <= now ? 'EXPIRED' : o.status, until: o.offerUntil.toISOString(), ...(people.get(o.studentId) ?? { studentId: o.studentId, name: '—', parent: null, phone: null }) })),
  }
}

/** Early alert: groups near the end of their month whose answers already leave the next month short. */
export async function atRiskGroups(user: { id: string; role: string; campusId?: string | null }, campusId?: string | null, opts: { countOnly?: boolean } = {}) {
  if (!(await gatherSettings()).on) return []
  const { groupWhere } = await import('@/lib/places/rules')
  const places = await requestPlaces(user as never, campusId ?? null)
  // only groups that were already asked «continuing?» (the last N sessions of the month)
  const asked = (await prisma.renewalRequest.findMany({ where: { createdAt: { gte: new Date(Date.now() - 60 * 24 * H) } }, select: { classSectionId: true }, distinct: ['classSectionId'] })).map((r) => r.classSectionId)
  const groups = await prisma.classSection.findMany({
    where: { AND: [groupWhere(places as never), { id: { in: asked }, kind: 'GROUP', status: 'ACTIVE', isActive: true, levelId: { not: null } }] },
    select: { id: true, className: true, sectionName: true, campusId: true, currentCycleNumber: true, unnamedHeadcount: true, campus: { select: { name: true } }, level: { include: { subject: true } } }, take: 200,
  })
  const { sessionsBefore } = await getRenewalSettings()
  const out = []
  for (const g of groups) {
    if (!g.level || g.unnamedHeadcount) continue
    const min = (await policyForGroup(g.id)).minStudents
    if (!min) continue
    const [active, answers, p, next] = await Promise.all([
      prisma.studentEnrollment.findMany({ where: { classSectionId: g.id, status: 'ACTIVE' }, select: { studentId: true } }),
      prisma.renewalRequest.findMany({ where: { classSectionId: g.id }, select: { studentId: true, status: true } }),
      cycleProgress(g.id), getNextStep(g.level as never, g.currentCycleNumber),
    ])
    if (!p || p.remaining > Math.max(1, sessionsBefore) || next?.kind !== 'NEXT_MONTH') continue
    const ids = new Set(active.map((a) => a.studentId))
    const of = (s: string) => answers.filter((a) => ids.has(a.studentId) && a.status === s).length
    const yes = of('YES'); const no = of('NO')
    const r = riskOf({ yes, no, pending: ids.size - yes - no }, min)
    if (!r.atRisk) continue
    const waiting = await prisma.waitingListEntry.count({ where: { status: 'WAITING', levelId: g.level.id, campusId: g.campusId, OR: [{ classSectionId: null }, { classSectionId: g.id }] } })
    out.push({ id: g.id, name: groupLabel(g), branch: g.campus?.name ?? '', level: `${g.level.subject?.name ?? ''} › ${g.level.name}`, sessionsLeft: p.remaining, min, yes, no, pending: ids.size - yes - no, expected: r.expected, missing: r.missing, waiting, former: opts.countOnly ? [] : await formerStudents(g.level.id, g.campusId) })
  }
  return out.sort((a, b) => a.sessionsLeft - b.sessionsLeft || b.missing - a.missing)
}

/** The parent home: seats offered to the children, and their groups that are being completed. */
export async function familyGathering(studentIds: string[]) {
  if (!studentIds.length) return { offers: [], waiting: [] }
  const [offers, mine, kids] = await Promise.all([
    Promise.all([openSeatOffers(studentIds), prisma.gatherOffer.findMany({ where: { studentId: { in: studentIds }, status: 'OFFERED', offerUntil: { gt: new Date() } }, orderBy: { offerUntil: 'asc' }, select: { id: true, studentId: true, groupId: true, offerUntil: true } })]).then((l) => l.flat().sort((a, b) => a.offerUntil.getTime() - b.offerUntil.getTime())),
    prisma.studentEnrollment.findMany({ where: { studentId: { in: studentIds }, status: { in: [...IN_GROUP] } }, select: { studentId: true, classSectionId: true } }),
    prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, firstName: true } }),
  ])
  const name = new Map(kids.map((k) => [k.id, k.firstName]))
  const held = await prisma.groupGathering.findMany({ where: { status: 'OPEN', held: true, groupId: { in: mine.map((m) => m.classSectionId) } } })
  const groupIds = [...offers.map((o) => o.groupId), ...held.map((h) => h.groupId)]
  const groups = new Map((await prisma.classSection.findMany({ where: { id: { in: groupIds } }, select: { id: true, className: true, sectionName: true, scheduleSlots: true, campus: { select: { name: true } } } })).map((g) => [g.id, g]))
  const counts = new Map<string, number>()
  for (const h of held) counts.set(h.groupId, (await studentsIn(h.groupId)).length)
  return {
    offers: await Promise.all(offers.map(async (o) => ({ id: o.id, studentId: o.studentId, groupId: o.groupId, siblings: o.id.startsWith('w:') ? await siblingsFor(o.id.slice(2), studentIds) : [], child: name.get(o.studentId) ?? '', group: groupLabel(groups.get(o.groupId) ?? null), branch: groups.get(o.groupId)?.campus?.name ?? '', slots: groups.get(o.groupId)?.scheduleSlots ?? [], until: o.offerUntil.toISOString() }))),
    waiting: mine.flatMap((m) => {
      const h = held.find((x) => x.groupId === m.classSectionId)
      return h ? [{ studentId: m.studentId, child: name.get(m.studentId) ?? '', group: groupLabel(groups.get(h.groupId) ?? null), count: counts.get(h.groupId) ?? 0, min: h.minStudents, waitUntil: h.waitUntil }] : []
    }),
  }
}
