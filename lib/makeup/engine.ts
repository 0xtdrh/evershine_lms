/** a05 makeup sessions with another group of the same level — engine. Rules: ./rules. Server only. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { withNamedLock } from '@/lib/db/named-lock'
import { groupSeats, withSeatLock } from '@/lib/groups/capacity'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { overlapsBy } from '@/lib/rooms/rules'
import { groupWhere, type Places } from '@/lib/places/server'
import { cleanFeatures, feature } from '@/lib/family-packages/rules'
import { notifyFamilies, notifyUsers } from '@/lib/notifications/events'
import { allowance, allowedIn, DEFAULT_MAKEUP, NO_TEXT, sortOptions, whyNot, type Allowance, type MakeupInput, type MakeupSettings, type Option } from './rules'

export class MakeupError extends Error { constructor(public code: string, message: string, public status = 409) { super(message) } }
const KEY = 'makeup.settings'
export const makeupSettings = async (): Promise<MakeupSettings> => ({ ...DEFAULT_MAKEUP, ...(await getSetting<Partial<MakeupSettings>>(KEY, {})) })
export async function saveMakeupSettings(v: Partial<MakeupSettings>, userId: string) {
  const next = { ...(await makeupSettings()), ...v }
  await setSetting(KEY, next, userId)
  return next
}
const addDays = (d: string, n: number) => new Date(new Date(`${d}T00:00:00Z`).getTime() + n * 86_400_000).toISOString().slice(0, 10)
const label = (g: { className: string; sectionName: string }) => `${g.className} ${g.sectionName}`.trim()
const fmt = (d: string, ar = false) => new Date(`${d}T00:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const nowTime = () => new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' }).format(new Date())

async function allowanceFor(studentId: string, group: { id: string; levelId: string | null }, s: MakeupSettings): Promise<Allowance> {
  const sub = await prisma.packageSubscription.findFirst({ where: { studentId, levelId: group.levelId ?? '-', status: 'ACTIVE' }, orderBy: { createdAt: 'desc' }, select: { features: true } })
  // a package that says nothing about makeup sessions keeps the company's rule
  const f = sub && feature(cleanFeatures(sub.features), 'MAKEUP')
  const rule = f ? { count: f.n, per: f.per } : { count: s.count, per: s.per }
  const groups = rule.per === 'MONTH' ? [group.id] : (await prisma.classSection.findMany({ where: { levelId: group.levelId, enrollments: { some: { studentId } } }, select: { id: true } })).map((g) => g.id)
  return allowance(rule, await prisma.makeupBooking.count({ where: { studentId, fromGroupId: { in: groups }, status: { not: 'CANCELLED' } } }))
}

/** The sessions a child missed lately, each with its makeup (or why it cannot have one). */
export async function missedSessions(studentId: string) {
  const [settings, today] = [await makeupSettings(), cairoToday()]
  const rows = await prisma.enrollmentAttendanceRecord.findMany({
    where: { status: { in: ['ABSENT', 'EXCUSED'] }, attendanceDate: { gte: new Date(`${addDays(today, -Math.max(45, settings.daysBack))}T00:00:00Z`) }, studentEnrollment: { studentId, classSection: { kind: 'GROUP', levelId: { not: null } } } },
    orderBy: { attendanceDate: 'desc' }, take: 20, select: { attendanceDate: true, status: true, studentEnrollment: { select: { classSection: { select: { id: true, className: true, sectionName: true, levelId: true, campusId: true } } } } },
  })
  const booked = await prisma.makeupBooking.findMany({ where: { studentId } })
  const to = await prisma.classSection.findMany({ where: { id: { in: booked.map((b) => b.toGroupId) } }, select: { id: true, className: true, sectionName: true, campus: { select: { name: true } } } })
  const left = new Map<string, Allowance>()
  const out = []
  for (const r of rows) {
    const g = r.studentEnrollment.classSection, date = r.attendanceDate.toISOString().slice(0, 10)
    if (!left.has(g.id)) left.set(g.id, await allowanceFor(studentId, g, settings))
    const b = booked.find((x) => x.fromGroupId === g.id && x.missedDate === date && x.status !== 'CANCELLED') ?? null, a = left.get(g.id)!, host = b && to.find((x) => x.id === b.toGroupId)
    const no = whyNot({ settings: { ...settings, on: allowedIn(settings, g.campusId) }, status: r.status, daysAgo: Math.round((Date.parse(today) - Date.parse(date)) / 86_400_000), booked: b?.status ?? null, left: a.left })
    out.push({ groupId: g.id, group: label(g), date, status: r.status, allowance: a, no, noText: no ? NO_TEXT[no] : null, makeup: b ? { id: b.id, date: b.date, time: b.time, status: b.status, group: host ? label(host) : '', place: host?.campus.name ?? '' } : null })
  }
  return { settings: { on: settings.on, familyBooks: settings.familyBooks }, sessions: out }
}

/** The sessions of other groups of the same level he may join in the next three weeks. */
export async function makeupOptions(studentId: string, fromGroupId: string, missedDate: string, only?: { groupId: string }): Promise<Option[]> {
  const from = await prisma.classSection.findUnique({ where: { id: fromGroupId }, select: { id: true, levelId: true, campusId: true, currentCycleNumber: true, campus: { select: { partnerId: true } } } })
  if (!from?.levelId) return []
  const today = cairoToday()
  const { offPlaces } = await makeupSettings()
  const groups = await prisma.classSection.findMany({
    // the same lessons: the same level AND the same month of it; a partner's children stay in that partner's places
    where: { levelId: from.levelId, id: only ? only.groupId : { not: from.id }, currentCycleNumber: from.currentCycleNumber, kind: 'GROUP', status: 'ACTIVE', isActive: true, unnamedHeadcount: null, campusId: { notIn: offPlaces }, campus: { partnerId: from.campus.partnerId } },
    select: { id: true, className: true, sectionName: true, sessionMinutes: true, campus: { select: { name: true } } }, take: 40,
  })
  const mineIds = (await prisma.studentEnrollment.findMany({ where: { studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] as never[] }, classSection: { isActive: true, status: 'ACTIVE' } }, select: { classSectionId: true } })).map((e) => e.classSectionId)
  const others = groups.filter((g) => g.id !== from.id && !mineIds.includes(g.id))
  if (!others.length) return []
  const to = addDays(today, 21)
  const [occ, mine, missed, guests, { sessionMinutes }, seats, taken] = await Promise.all([
    occurrencesFor({ groupIds: others.map((g) => g.id) }, today, to), mineIds.length ? occurrencesFor({ groupIds: mineIds }, today, to) : [],
    occurrencesFor({ groupIds: [from.id] }, missedDate, missedDate, { pastCycle: true }),
    prisma.makeupBooking.findMany({ where: { toGroupId: { in: others.map((g) => g.id) }, date: { gte: today }, status: 'BOOKED' }, select: { toGroupId: true, date: true } }),
    getRoomsSettings(), Promise.all(others.map((g) => groupSeats(g.id))),
    prisma.makeupBooking.findMany({ where: { studentId, date: { gte: today }, status: 'BOOKED' }, select: { date: true, time: true } }),
  ])
  const n = missed[0]?.occurrences.find((o) => o.date === missedDate)?.sessionNumber ?? null
  // his own sessions, and the makeups he already booked: one hour never makes up two missed sessions
  const myDays = [...mine.flatMap((m) => m.occurrences.filter((o) => o.time && o.mode !== 'RECORDED' && o.status === 'SCHEDULED')), ...taken], now = nowTime()
  const out: Option[] = []
  others.forEach((g, i) => {
    for (const o of occ.find((x) => x.id === g.id)?.occurrences ?? []) {
      if (o.status !== 'SCHEDULED' || !o.time || o.mode === 'RECORDED' || o.date < today || (o.date === today && o.time <= now)) continue
      if (myDays.some((d) => d.date === o.date && overlapsBy(o.time, g.sessionMinutes || sessionMinutes, d.time, sessionMinutes))) continue
      const free = seats[i].max === null ? null : seats[i].max! - seats[i].count - guests.filter((x) => x.toGroupId === g.id && x.date === o.date).length
      if (free !== null && free <= 0) continue
      out.push({ groupId: g.id, group: label(g), place: g.campus.name, date: o.date, time: o.time, mode: o.mode, sessionNumber: o.sessionNumber, free, same: n !== null && o.sessionNumber === n })
    }
  })
  return sortOptions(out).slice(0, 20)
}

export async function bookMakeup(v: MakeupInput, by: { id: string; source: 'FAMILY' | 'STAFF' }) {
  // one booking of a child at a time (two groups at once would pass his allowance), then the seats of the group
  return withNamedLock(`tn-makeup:${v.studentId}`, () => withSeatLock(v.toGroupId, async () => {
    const { settings, sessions } = await missedSessions(v.studentId)
    if (by.source === 'FAMILY' && !settings.familyBooks) throw new MakeupError('DESK_ONLY', 'Ask the branch to book it · الفرع هو اللي بيحجز التعويض')
    const m = sessions.find((s) => s.groupId === v.fromGroupId && s.date === v.missedDate)
    if (!m) throw new MakeupError('NOT_MISSED', `${NO_TEXT.NOT_MISSED.en} · ${NO_TEXT.NOT_MISSED.ar}`)
    if (m.no) throw new MakeupError(m.no, `${NO_TEXT[m.no].en} · ${NO_TEXT[m.no].ar}`)
    const o = (await makeupOptions(v.studentId, v.fromGroupId, v.missedDate, { groupId: v.toGroupId })).find((x) => x.date === v.date)
    if (!o) throw new MakeupError('NO_SEAT', 'This time is not available any more, choose another · الميعاد ده مبقاش متاح، اختار غيره')
    const data = { toGroupId: v.toGroupId, date: v.date, time: o.time, status: 'BOOKED', source: by.source, note: v.note ?? null, createdById: by.id, markedById: null }
    const key = { studentId: v.studentId, fromGroupId: v.fromGroupId, missedDate: v.missedDate }
    const row = await prisma.makeupBooking.upsert({ where: { studentId_fromGroupId_missedDate: key }, create: { ...key, ...data }, update: data })
    await tell(row, o)
    return { ...row, group: o.group, place: o.place }
  }), () => { throw new MakeupError('BUSY', 'Being booked right now, try again · بيتحجز دلوقتي، جرّب تاني') })
}

async function tell(b: { id: string; studentId: string; toGroupId: string; date: string; time: string; missedDate: string }, o: { group: string; place: string }) {
  await notifyFamilies([b.studentId], 'MAKEUP_SESSION', (s) => ({
    title: 'Makeup session booked', titleAr: 'حصة التعويض اتحجزت',
    message: `${s.firstName} makes up the session of ${fmt(b.missedDate)}: ${fmt(b.date)} at ${b.time}, ${o.group}, ${o.place}.`,
    messageAr: `${s.firstName} هيعوّض حصة ${fmt(b.missedDate, true)}: ${fmt(b.date, true)} الساعة ${b.time}، ${o.group}، ${o.place}.`, relatedId: b.toGroupId,
  }), { includeStudent: true })
  const [g] = await occurrencesFor({ groupIds: [b.toGroupId] }, b.date, b.date)
  const s = await prisma.student.findUnique({ where: { id: b.studentId }, select: { firstName: true, lastName: true } })
  if (g?.teacherUserId && s) await notifyUsers([g.teacherUserId], 'MAKEUP_GUEST', { title: 'A guest in your session', titleAr: 'ضيف في حصتك', message: `${s.firstName} ${s.lastName} makes up a session with ${o.group} on ${fmt(b.date)} at ${b.time}.`, messageAr: `${s.firstName} ${s.lastName} هيعوّض حصة مع ${o.group} يوم ${fmt(b.date, true)} الساعة ${b.time}.`, relatedId: b.toGroupId }, { campusId: g.campusId })
}

export async function cancelMakeup(id: string, by: { family: boolean }) {
  const b = await prisma.makeupBooking.findUnique({ where: { id } })
  if (!b || b.status !== 'BOOKED') throw new MakeupError('NOT_FOUND', 'Nothing to cancel · مفيش حجز يتلغي', 404)
  const today = cairoToday()
  if (by.family && (b.date < today || (b.date === today))) throw new MakeupError('TOO_LATE', 'It is today: call the branch · الحصة النهارده: كلّم الفرع')
  await prisma.makeupBooking.updateMany({ where: { id, status: 'BOOKED' }, data: { status: 'CANCELLED' } })
}

export async function markMakeup(id: string, status: 'ATTENDED' | 'MISSED', userId: string) {
  const b = await prisma.makeupBooking.findUnique({ where: { id } })
  if (!b || b.status === 'CANCELLED') throw new MakeupError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (b.date > cairoToday()) throw new MakeupError('EARLY', 'The session has not started yet · الحصة لسه مجتش')
  await prisma.makeupBooking.update({ where: { id }, data: { status, markedById: userId } })
}

/** The guests of one session (beside the group's own list on the attendance screen). */
export async function guestsOn(groupId: string, date: string) {
  const rows = await prisma.makeupBooking.findMany({ where: { toGroupId: groupId, date, status: { not: 'CANCELLED' } } })
  if (!rows.length) return []
  const [st, gr] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true, medicalNotes: true } }),
    prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.fromGroupId) } }, select: { id: true, className: true, sectionName: true } }),
  ])
  return rows.map((r) => {
    const s = st.find((x) => x.id === r.studentId), g = gr.find((x) => x.id === r.fromGroupId)
    return { id: r.id, studentId: r.studentId, name: s ? `${s.firstName} ${s.lastName}`.trim() : '', from: g ? label(g) : '', missedDate: r.missedDate, status: r.status, note: r.note, hasMedical: !!s?.medicalNotes }
  })
}

/** The host group went on to its next month: the coming guests go with it. */
export const carryGuests = (fromId: string, toId: string) => prisma.makeupBooking.updateMany({ where: { toGroupId: fromId, status: 'BOOKED', date: { gte: cairoToday() } }, data: { toGroupId: toId } })

/** Daily: a host session that was cancelled or moved frees the makeup and tells the family to choose another. */
export async function makeupDailyJob() {
  const rows = await prisma.makeupBooking.findMany({ where: { status: 'BOOKED', date: { gte: cairoToday() } }, take: 500 })
  let freed = 0
  const { sessionTime } = await import('@/lib/teachers/busy-on-date')
  for (const b of rows) {
    const t = await sessionTime(b.toGroupId, b.date)
    if (t && !t.off) { if (t.time !== b.time) await prisma.makeupBooking.update({ where: { id: b.id }, data: { time: t.time } }); continue }
    if (!(await prisma.makeupBooking.updateMany({ where: { id: b.id, status: 'BOOKED' }, data: { status: 'CANCELLED' } })).count) continue
    freed++
    await notifyFamilies([b.studentId], 'MAKEUP_SESSION', (s) => ({ title: 'Choose another makeup time', titleAr: 'اختار ميعاد تعويض تاني', message: `The session of ${fmt(b.date)} is off. ${s.firstName}'s makeup is still his: choose another time.`, messageAr: `حصة ${fmt(b.date, true)} اتلغت. تعويض ${s.firstName} لسه محفوظ: اختار ميعاد تاني.`, relatedId: b.fromGroupId }))
  }
  return { freed }
}
/** Guests of the last two weeks nobody marked: the instructor of the host group, or the places of the desk. */
export async function makeupsToMark(user: { id: string; role: string }, pl: Places) {
  const today = cairoToday(), teacher = user.role === 'TEACHER'
  const rows = await prisma.makeupBooking.findMany({ where: { status: 'BOOKED', date: { lt: today, gte: addDays(today, -14) } }, select: { toGroupId: true }, take: 500 })
  if (!rows.length) return 0
  const mine = new Set((await prisma.classSection.findMany({ where: { id: { in: rows.map((r) => r.toGroupId) }, ...(teacher ? { subjectOfferings: { some: { teacher: { userId: user.id } } } } : pl.all ? {} : groupWhere(pl)) }, select: { id: true } })).map((g) => g.id))
  return rows.filter((r) => mine.has(r.toGroupId)).length
}
