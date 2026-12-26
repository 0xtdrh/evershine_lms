/**
 * Stage 3-C — the week in one place (server). Rules: ./rules.ts.
 * Built on what is there: tasks (WorkTask), meetings (WorkMeeting), family health, complaints, attendance. Nothing here
 * writes money or a child's record.
 */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { cairoMidnight, cairoNextMidnight, cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { loadPlaces } from '@/lib/places/server'
import { ALL_PLACES, type Places } from '@/lib/places/rules'
import { staffNames } from '@/lib/contacts/contact-log'
import { managerUserIds, notifyUsers } from '@/lib/notifications/events'
import { WorkError, people, saveTask, visibleIds } from '@/lib/work/engine'
import {
  DEFAULT_WEEKLY, addDays, checkinDue, newPromises, nearMeeting, planProblem, sheetDue, sheetId, teamReasons, topChanges, weekDays, weekKey, weekday, weeklySchema, withDiff,
  type Change, type MeetingKind, type Metric, type Promise_, type WeeklySettings,
} from './rules'

type User = { id: string; role: string }
const can = (u: User, a: 'create' | 'read' | 'update') => checkPermission(u.role as never, 'work_tasks', a)
const no = (en: string, ar: string) => new WorkError('FORBIDDEN', `${en} · ${ar}`)
const ASKED = ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']
const nowTime = () => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }).format(new Date())

// ── settings ──
const KEY = 'work.weekly'
export const weeklySettings = async (): Promise<WeeklySettings> => weeklySchema.catch(DEFAULT_WEEKLY).parse(await getSetting(KEY, DEFAULT_WEEKLY))
/** Whole-company times: a person who manages every place. */
export const canSetWeekly = async (u: User) => can(u, 'update') && (await loadPlaces(u)).all
export async function saveWeeklySettings(user: User, v: unknown) {
  if (!(await canSetWeekly(user))) throw no('The company sets the week', 'إدارة الشركة بس اللي تغيّر مواعيد الأسبوع')
  const next = weeklySchema.parse({ ...(await weeklySettings()), ...(v as object) })
  if (next.instructorsLeadId) {
    const lead = await prisma.user.findFirst({ where: { id: next.instructorsLeadId, isActive: true }, select: { role: true } })
    // whoever leads gives the decisions out as tasks, so he must be somebody who may
    if (!lead || !checkPermission(String(lead.role) as never, 'work_tasks', 'create')) throw new WorkError('INVALID', 'The leader must be somebody who gives tasks (a manager) · اللي بيدير الاجتماع لازم يكون مدير يقدر يدّي مهام')
  }
  await setSetting(KEY, next, user.id)
  return next
}

// ── S2734 three questions a week ──
/** Whose answers this person reads: the people of his places, and whoever has him as the direct manager. Never his own, and
 *  a branch manager never reads the company's management. */
async function teamOf(user: User): Promise<string[]> {
  const [seen, direct, p] = await Promise.all([visibleIds(user), prisma.user.findMany({ where: { managerUserId: user.id, isActive: true }, select: { id: true } }), loadPlaces(user)])
  const list = seen === null ? [] : (await people(user)).filter((x) => x.role !== 'SUPER_ADMIN' && (p.all || x.role !== 'ADMIN')).map((x) => x.id)
  return [...new Set([...list, ...direct.map((d) => d.id)])].filter((id) => id !== user.id)
}
const promisesOf = (v: unknown): Promise_[] => (Array.isArray(v) ? (v as Promise_[]) : [])

export async function myCheckin(user: User) {
  const today = cairoToday(), week = weekKey(today)
  const s = await weeklySettings()
  const [row, last, mine] = await Promise.all([
    prisma.weeklyCheckin.findUnique({ where: { userId_week: { userId: user.id, week } } }),
    prisma.weeklyCheckin.findUnique({ where: { userId_week: { userId: user.id, week: addDays(week, -7) } } }),
    prisma.workTask.count({ where: { assigneeId: user.id, status: 'DONE', doneAt: { gte: cairoMidnight(weekDays(week).from) } } }),
  ])
  const ids = [...promisesOf(row?.promises), ...promisesOf(last?.promises)].map((x) => x.taskId).filter((x): x is string => !!x)
  const done = new Set((await prisma.workTask.findMany({ where: { id: { in: ids }, status: 'DONE' }, select: { id: true } })).map((t) => t.id))
  const mark = (v: unknown) => promisesOf(v).map((x) => ({ text: x.text, done: !!x.taskId && done.has(x.taskId) }))
  return {
    on: s.checkinOn && ASKED.includes(user.role), week, due: checkinDue(s, today), doneThisWeek: mine,
    mine: row ? { id: row.id, done: row.done, blocked: row.blocked, isPrivate: row.isPrivate, promises: mark(row.promises), reply: row.reply, repliedAt: row.repliedAt } : null,
    last: last ? { promises: mark(last.promises), reply: last.reply } : null,
  }
}

async function bossesOf(userId: string): Promise<{ ids: string[]; campusId: string | null }> {
  const u = await prisma.user.findUnique({ where: { id: userId }, select: { managerUserId: true, role: true } })
  const campusId = u ? (await loadPlaces({ id: userId, role: String(u.role) })).primary : null
  const active = u?.managerUserId ? await (await import('@/lib/users/active')).activeUserIds([u.managerUserId]) : []
  return { ids: (active.length ? active : await managerUserIds(campusId)).filter((x) => x !== userId), campusId }
}

export async function saveCheckin(user: User, v: { done: string; blocked?: string | null; promises: string[]; isPrivate?: boolean }) {
  const s = await weeklySettings()
  if (!s.checkinOn || !ASKED.includes(user.role)) throw no('Nothing to answer this week', 'مفيش أسئلة ليك الأسبوع ده')
  const week = weekKey(cairoToday()), where = { userId_week: { userId: user.id, week } }
  const blocked = v.blocked?.trim() || null
  // the row first: two presses at once meet on the same row (unique user + week), and only one of them makes the tasks
  const old = await prisma.weeklyCheckin.findUnique({ where })
  const row = await prisma.weeklyCheckin.upsert({ where, create: { userId: user.id, week, done: v.done.trim(), blocked, isPrivate: !!v.isPrivate, promises: [] }, update: { done: v.done.trim(), blocked, isPrivate: !!v.isPrivate } })
  const kept = promisesOf(row.promises), add = newPromises(kept, v.promises)
  if (add.length) {
    const claim = await prisma.weeklyCheckin.updateMany({ where: { id: row.id, version: row.version }, data: { version: { increment: 1 } } })
    if (claim.count) {
      const made: Promise_[] = []
      for (const text of add) made.push({ text, taskId: (await saveTask(user, null, { title: text, dueDate: addDays(week, 7), linkType: 'CHECKIN', linkId: row.id })).id })
      await prisma.weeklyCheckin.update({ where: { id: row.id }, data: { promises: [...kept, ...made] as unknown as Prisma.InputJsonValue } })
    }
  }
  // the manager hears it only when something stops the person, and once per text
  if (blocked && blocked !== old?.blocked) {
    const [{ ids, campusId }, names] = await Promise.all([bossesOf(user.id), staffNames([user.id])])
    const who = names.get(user.id) ?? '—'
    await notifyUsers(ids, 'WEEKLY_CHECKIN', { title: `${who} is stuck on something`, titleAr: `${who}: فيه حاجة موقّفاه`, message: blocked.slice(0, 200), messageAr: blocked.slice(0, 200), relatedId: row.id }, { campusId })
  }
  return myCheckin(user)
}

export async function teamCheckins(user: User, week?: string) {
  const w = week ? weekKey(week) : weekKey(cairoToday())
  const ids = await teamOf(user)
  if (!ids.length) return { week: w, canRead: false, rows: [], missing: [] }
  const asked = (await prisma.user.findMany({ where: { id: { in: ids }, isActive: true, role: { in: ASKED as never } }, select: { id: true } })).map((u) => u.id)
  const [rows, names] = await Promise.all([prisma.weeklyCheckin.findMany({ where: { week: w, userId: { in: asked } }, orderBy: { createdAt: 'asc' } }), staffNames(asked)])
  const taskIds = rows.flatMap((r) => promisesOf(r.promises).map((x) => x.taskId)).filter((x): x is string => !!x)
  const done = new Set((await prisma.workTask.findMany({ where: { id: { in: taskIds }, status: 'DONE' }, select: { id: true } })).map((t) => t.id))
  const has = new Set(rows.map((r) => r.userId))
  return {
    week: w, canRead: true,
    rows: rows.map((r) => ({ id: r.id, name: names.get(r.userId) ?? '—', done: r.done, blocked: r.blocked, isPrivate: r.isPrivate, reply: r.reply, promises: promisesOf(r.promises).map((x) => ({ text: x.text, done: !!x.taskId && done.has(x.taskId) })) }))
      .sort((a, b) => Number(!!b.blocked && !b.reply) - Number(!!a.blocked && !a.reply)),
    missing: asked.filter((id) => !has.has(id)).map((id) => names.get(id) ?? '—'),
  }
}

export async function replyCheckin(user: User, id: string, reply: string) {
  const row = await prisma.weeklyCheckin.findUnique({ where: { id } })
  if (!row) throw new WorkError('NOT_FOUND', 'Not found · مش موجود')
  if (!(await teamOf(user)).includes(row.userId)) throw no('Not one of your team', 'مش من فريقك')
  await prisma.weeklyCheckin.update({ where: { id }, data: { reply: reply.trim(), repliedById: user.id, repliedAt: new Date() } })
  await notifyUsers([row.userId], 'WEEKLY_CHECKIN', { title: 'Your manager answered your week', titleAr: 'مديرك رد على أسبوعك', message: reply.trim().slice(0, 200), messageAr: reply.trim().slice(0, 200), relatedId: id })
  return { saved: true }
}

/** Once a week, on the chosen day: whoever has not written yet. */
export async function checkinReminder() {
  const s = await weeklySettings(), today = cairoToday(), week = weekKey(today)
  if (!s.checkinOn || weekday(today) !== s.checkinDay || (await getSetting<string>('work.checkinReminded', '')) === week) return { told: 0 }
  await setSetting('work.checkinReminded', week)
  const [users, wrote] = await Promise.all([
    prisma.user.findMany({ where: { isActive: true, role: { in: ASKED as never } }, select: { id: true } }),
    prisma.weeklyCheckin.findMany({ where: { week }, select: { userId: true } })])
  const has = new Set(wrote.map((w) => w.userId))
  return { told: await notifyUsers(users.map((u) => u.id).filter((id) => !has.has(id)), 'WEEKLY_CHECKIN', { title: 'Your week in 3 questions', titleAr: 'أسبوعك في 3 أسئلة', message: 'What did you finish, what is stopping you, what is next? One minute.', messageAr: 'خلّصت إيه؟ إيه وقّفك؟ هتعمل إيه الأسبوع الجاي؟ دقيقة واحدة.' }) }
}

export async function weeklyCounts(user: User) {
  const today = cairoToday(), week = weekKey(today), s = await weeklySettings()
  const mine = ASKED.includes(user.role) && checkinDue(s, today) && !(await prisma.weeklyCheckin.count({ where: { userId: user.id, week } })) ? 1 : 0
  const team = await teamOf(user)
  const stuck = team.length ? await prisma.weeklyCheckin.count({ where: { userId: { in: team }, week: { gte: addDays(week, -7) }, blocked: { not: null }, reply: null } }) : 0
  const meetings = await prisma.workMeeting.count({ where: { state: 'PREPARED', createdById: user.id, date: { gte: addDays(today, -7) } } })
  return { mine, stuck, meetings }
}

// ── the numbers of a span (inclusive days) ──
const inPlace = (p: Places, col: Prisma.Sql) => (p.all ? Prisma.empty : Prisma.sql`AND ${col} IN (${Prisma.join(p.campusIds.length ? p.campusIds : ['__none__'])})`)

async function spanNumbers(p: Places, from: string, to: string, money: boolean, spend: boolean) {
  const d1 = new Date(`${from}T00:00:00.000Z`), d2 = new Date(`${to}T00:00:00.000Z`), t1 = cairoMidnight(from), t2 = cairoNextMidnight(to)
  const place = p.all ? {} : { campusId: { in: p.campusIds } }
  const gPlace = Prisma.sql`COALESCE(c.campusId, s.campusId)`
  const [att, firsts, bookings, complaints, rating, paid, back, spent] = await Promise.all([
    prisma.$queryRaw<{ sessions: bigint; n: bigint; p: bigint }[]>`
      SELECT COUNT(DISTINCT e.classSectionId, r.attendanceDate) AS sessions, COUNT(*) AS n, SUM(r.status IN ('PRESENT','LATE')) AS p
      FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId JOIN ClassSection c ON c.id = e.classSectionId
      WHERE r.attendanceDate BETWEEN ${d1} AND ${d2} ${inPlace(p, Prisma.sql`c.campusId`)}`,
    prisma.$queryRaw<{ n: bigint }[]>`
      SELECT COUNT(*) AS n FROM (SELECT e.studentId, MIN(r.attendanceDate) AS f FROM EnrollmentAttendanceRecord r JOIN StudentEnrollment e ON e.id = r.studentEnrollmentId JOIN ClassSection c ON c.id = e.classSectionId
      WHERE 1 = 1 ${inPlace(p, Prisma.sql`c.campusId`)} GROUP BY e.studentId) x WHERE x.f BETWEEN ${d1} AND ${d2}`,
    prisma.courseBooking.count({ where: { createdAt: { gte: t1, lt: t2 }, ...place } }),
    prisma.complaint.count({ where: { createdAt: { gte: t1, lt: t2 }, kind: { notIn: ['PRAISE', 'SUGGESTION'] }, ...place } }),
    prisma.$queryRaw<{ a: number | null }[]>`
      SELECT AVG(f.rating) AS a FROM SessionFeedback f JOIN ClassSection c ON c.id = f.classSectionId WHERE f.sessionDate BETWEEN ${d1} AND ${d2} ${inPlace(p, Prisma.sql`c.campusId`)}`,
    money ? prisma.$queryRaw<{ a: number | null }[]>`
      SELECT SUM(p.amount) AS a FROM FeePayment p JOIN FeeInvoice i ON i.id = p.invoiceId LEFT JOIN ClassSection c ON c.id = i.classSectionId JOIN Student s ON s.id = p.studentId
      WHERE p.status = 'COMPLETED' AND p.paymentDate >= ${t1} AND p.paymentDate < ${t2} ${inPlace(p, gPlace)}` : Promise.resolve([{ a: null }]),
    money ? prisma.$queryRaw<{ a: number | null }[]>`
      SELECT SUM(f.amount) AS a FROM Refund f JOIN FeeInvoice i ON i.id = f.invoiceId LEFT JOIN ClassSection c ON c.id = i.classSectionId JOIN Student s ON s.id = f.studentId
      WHERE f.status = 'APPROVED' AND f.approvedAt >= ${t1} AND f.approvedAt < ${t2} ${inPlace(p, gPlace)}` : Promise.resolve([{ a: null }]),
    spend ? prisma.expense.aggregate({ where: { isDeleted: false, isApproved: true, date: { gte: d1, lte: d2 }, ...place }, _sum: { amount: true } }) : Promise.resolve(null),
  ])
  const n = Number(att[0]?.n ?? 0)
  return {
    sessions: Number(att[0]?.sessions ?? 0), attendance: n ? Math.round((Number(att[0].p) / n) * 100) : null, fresh: Number(firsts[0]?.n ?? 0), bookings, complaints,
    rating: rating[0]?.a == null ? null : Math.round(Number(rating[0].a) * 10) / 10,
    income: money ? Math.round(Number(paid[0]?.a ?? 0) - Number(back[0]?.a ?? 0)) : null, spent: spent ? Math.round(Number(spent._sum.amount ?? 0)) : null,
  }
}
type Nums = Awaited<ReturnType<typeof spanNumbers>>
function metrics(a: Nums, b: Nums): Metric[] {
  const m = (key: keyof Nums, en: string, ar: string, higherIsBetter: boolean, unit: Metric['unit'] = 'count'): Metric => ({ key, en, ar, now: a[key], prev: b[key], higherIsBetter, unit })
  return [
    m('attendance', 'Attendance', 'نسبة الحضور', true, 'pct'), m('sessions', 'Sessions held', 'حصص اتعملت', true), m('fresh', 'New children (first session)', 'أطفال جداد (أول حصة)', true),
    m('bookings', 'New bookings', 'حجوزات جديدة', true), m('complaints', 'Complaints and requests', 'شكاوى وطلبات', false), m('rating', 'Session rating', 'تقييم الحصص', true, 'score'),
    ...(a.income === null ? [] : [m('income', 'Money in', 'فلوس دخلت', true, 'money')]), ...(a.spent === null ? [] : [m('spent', 'Expenses', 'مصاريف', false, 'money')]),
  ]
}

// ── S2773 the meeting sheet ──
export interface Sheet { madeAt: string; changes: Change[]; risk: { child: string; reasons: { en: string; ar: string }[] }[]; blocked: { name: string; text: string }[] }
const onlyPlaces = (campusIds: string[]): Places => ({ all: false, campusIds, groupIds: [], primary: campusIds[0] ?? null })

async function makeSheet(leader: User, p: Places, team: string[], date: string): Promise<Sheet> {
  const week = weekKey(date)
  const [a, b, health, notes, names] = await Promise.all([
    spanNumbers(p, addDays(date, -7), addDays(date, -1), false, false), spanNumbers(p, addDays(date, -14), addDays(date, -8), false, false),
    import('@/lib/crm/bodies-engine').then((m) => m.familiesHealth(leader, true, p)),
    prisma.weeklyCheckin.findMany({ where: { userId: { in: team }, week: { in: [week, addDays(week, -7)] }, blocked: { not: null }, isPrivate: false, createdAt: { gte: cairoMidnight(addDays(date, -7)) } }, orderBy: { createdAt: 'desc' } }),
    staffNames(team),
  ])
  return {
    madeAt: new Date().toISOString(), changes: topChanges(metrics(a, b)),
    risk: health.rows.map((r) => ({ child: r.children.join('، '), reasons: teamReasons(r.reasons) })).filter((r) => r.reasons.length).slice(0, 6),
    blocked: notes.slice(0, 10).map((n) => ({ name: names.get(n.userId) ?? '—', text: n.blocked! })),
  }
}

async function staffOf(campusId: string): Promise<{ id: string; role: string }[]> {
  const w = { campusId }
  return (await prisma.user.findMany({ where: { isActive: true, OR: [{ admin: w }, { secretary: w }, { branchManager: w }, { accountant: w }, { teacher: w }] }, select: { id: true, role: true } })).map((u) => ({ id: u.id, role: String(u.role) }))
}
const owner = () => prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, role: true } })

/** Makes the sheet of one meeting (the hour before it, or by the button) and tells the people in it. Once per place and day. */
export async function prepareMeeting(kind: MeetingKind, campusId: string | null, opts: { by?: User; date?: string } = {}) {
  const date = opts.date ?? cairoToday(), id = sheetId(kind, campusId, date), s = await weeklySettings()
  const there = await prisma.workMeeting.findUnique({ where: { id }, select: { id: true, state: true, meetAt: true, createdById: true } })
  const planned = there?.state === 'PLANNED' ? there : null
  if (there && !planned) return { id, made: false }
  const campus = campusId ? await prisma.campus.findUnique({ where: { id: campusId }, select: { name: true } }) : null
  const team = kind === 'BRANCH' ? await staffOf(campusId!) : (await prisma.user.findMany({ where: { isActive: true, role: 'TEACHER' as never }, select: { id: true, role: true } })).map((u) => ({ id: u.id, role: String(u.role) }))
  const own = await owner()
  const leadId = opts.by?.id ?? planned?.createdById ?? (kind === 'BRANCH' ? team.find((t) => t.role === 'BRANCH_MANAGER')?.id : s.instructorsLeadId) ?? own?.id
  const lead = leadId ? await prisma.user.findFirst({ where: { id: leadId, isActive: true }, select: { id: true, role: true } }) ?? own : own
  if (!lead) return { id: null, made: false }
  const leader = { id: lead.id, role: String(lead.role) }
  const p = kind === 'BRANCH' ? onlyPlaces([campusId!]) : ALL_PLACES
  const previous = await prisma.workMeeting.findFirst({ where: { kind, ...(kind === 'BRANCH' ? { campusId } : {}), date: { lt: date }, state: { not: 'PLANNED' } }, orderBy: { date: 'desc' }, select: { id: true } })
  const sheet = await makeSheet(leader, p, team.map((t) => t.id), date)
  const attendeeIds = [...new Set([leader.id, ...team.map((t) => t.id)])].slice(0, 50)
  const titleAr = kind === 'BRANCH' ? `اجتماع الأسبوع — ${campus?.name ?? ''}` : 'اجتماع المدربين'
  const data = { state: 'PREPARED', attendeeIds, previousId: previous?.id ?? null, sheet: sheet as unknown as Prisma.InputJsonValue }
  try {
    if (planned) { if (!(await prisma.workMeeting.updateMany({ where: { id, state: 'PLANNED' }, data })).count) return { id, made: false } }
    else await prisma.workMeeting.create({ data: { ...data, id, kind, title: titleAr, date, meetAt: opts.by ? nowTime() : kind === 'BRANCH' ? s.branchTime : s.instructorsTime, campusId, createdById: leader.id } })
  } catch (e) {
    if ((e as { code?: string }).code === 'P2002') return { id, made: false } // the same sheet, made a moment ago
    throw e
  }
  await notifyUsers(attendeeIds.filter((x) => x !== opts.by?.id), 'WEEKLY_MEETING', { title: 'The meeting sheet is ready', titleAr: 'ورقة الاجتماع جاهزة', message: `${kind === 'BRANCH' ? campus?.name ?? '' : 'Instructors'} — 10 minutes`, messageAr: `${titleAr} — 10 دقايق`, relatedId: id }, { campusId })
  return { id, made: true }
}

/** A branch's meeting is its manager's, the instructors' one the company's. */
async function mayHold(user: User, kind: MeetingKind, campusId: string | null) {
  if (!can(user, 'create')) throw no('Managers prepare the meeting', 'المديرين بس اللي بيجهّزوا الاجتماع')
  const p = await loadPlaces(user)
  if (kind === 'INSTRUCTORS' ? !p.all : !campusId || (!p.all && !p.campusIds.includes(campusId))) throw no('Not your place', 'مش مكانك')
  if (kind === 'BRANCH' && !(await prisma.campus.findFirst({ where: { id: campusId!, isActive: true }, select: { id: true } }))) throw new WorkError('NOT_FOUND', 'Place not found · المكان مش موجود')
}
export async function prepareNow(user: User, kind: MeetingKind, campusId: string | null) {
  await mayHold(user, kind, campusId)
  return prepareMeeting(kind, kind === 'BRANCH' ? campusId : null, { by: user })
}
/** S2791: «the next meeting is on …» — one coming meeting per place (a new date replaces it); its people are told, the sheet makes itself an hour before. */
export async function planMeeting(user: User, kind: MeetingKind, place: string | null, date: string, time: string) {
  await mayHold(user, kind, place)
  const bad = planProblem(date, time, cairoToday(), nowTime()), campusId = kind === 'BRANCH' ? place : null, id = sheetId(kind, campusId, date)
  if (bad) throw new WorkError('INVALID', bad === 'PAST' ? 'This hour has passed · الميعاد ده فات' : 'Choose a day within 90 days · اختار يوم خلال 90 يوم')
  const [campus, team, there] = await Promise.all([
    campusId ? prisma.campus.findUnique({ where: { id: campusId }, select: { name: true } }) : null,
    kind === 'BRANCH' ? staffOf(campusId!) : prisma.user.findMany({ where: { isActive: true, role: 'TEACHER' as never }, select: { id: true } }),
    prisma.workMeeting.findUnique({ where: { id }, select: { state: true } }),
  ])
  if (there && there.state !== 'PLANNED') throw new WorkError('INVALID', 'There is a meeting on this day already · في اجتماع اليوم ده بالفعل')
  const attendeeIds = [...new Set([user.id, ...team.map((t) => t.id)])].slice(0, 50), title = kind === 'BRANCH' ? `اجتماع الأسبوع — ${campus?.name ?? ''}` : 'اجتماع المدربين'
  const moved = await prisma.$transaction(async (tx) => {
    const old = await tx.workMeeting.deleteMany({ where: { kind, campusId, state: 'PLANNED' } })
    await tx.workMeeting.create({ data: { id, kind, state: 'PLANNED', title, date, meetAt: time, campusId, attendeeIds, createdById: user.id } })
    return old.count > 0
  })
  const day = (l: string) => new Intl.DateTimeFormat(l, { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`))
  await notifyUsers(attendeeIds.filter((x) => x !== user.id), 'WEEKLY_MEETING', { title: moved ? 'The meeting moved' : 'The next meeting', titleAr: moved ? 'ميعاد الاجتماع اتغيّر' : 'ميعاد الاجتماع الجاي', message: `${kind === 'BRANCH' ? campus?.name ?? '' : 'Instructors'}: ${day('en-GB')} ${time}`, messageAr: `${title}: ${day('ar-EG-u-nu-latn')} الساعة ${time}`, relatedId: id }, { campusId })
  return { id, moved }
}
export async function cancelPlanned(user: User, id: string) {
  const m = await prisma.workMeeting.findUnique({ where: { id } })
  if (!m || m.state !== 'PLANNED') throw new WorkError('NOT_FOUND', 'No such coming meeting · مفيش ميعاد جاي بالشكل ده')
  await mayHold(user, m.kind as MeetingKind, m.campusId)
  if (!(await prisma.workMeeting.deleteMany({ where: { id, state: 'PLANNED' } })).count) return { cancelled: false }
  await notifyUsers(((m.attendeeIds as string[] | null) ?? []).filter((x) => x !== user.id), 'WEEKLY_MEETING', { title: 'The meeting is cancelled', titleAr: 'الاجتماع اتلغى', message: `${m.date} ${m.meetAt ?? ''}`, messageAr: `${m.title}: ${m.date} الساعة ${m.meetAt ?? ''}`, relatedId: id }, { campusId: m.campusId })
  return { cancelled: true }
}

/** The meeting is over: who came, the notes, and each decision becomes a task with a name and a day. Once. */
export async function closeMeeting(user: User, id: string, v: { attendeeIds?: string[]; notes?: string | null; decisions: { title: string; assigneeId: string; dueDate: string }[] }) {
  const m = await prisma.workMeeting.findUnique({ where: { id } })
  if (!m) throw new WorkError('NOT_FOUND', 'Meeting not found · الاجتماع مش موجود')
  const p = await loadPlaces(user)
  if (m.createdById !== user.id && !(can(user, 'create') && (p.all || (!!m.campusId && p.campusIds.includes(m.campusId))))) throw no('Not your meeting', 'مش اجتماعك')
  const allowed = new Set((await people(user)).map((x) => x.id)), came = new Set((m.attendeeIds as string[] | null) ?? [])
  // checked before anything is written: a wrong name must not leave the meeting closed without its decisions
  if (v.decisions.some((d) => !allowed.has(d.assigneeId))) throw no('A decision goes to somebody in your places', 'القرار لازم يبقى باسم حد من أماكنك')
  const attendeeIds = v.attendeeIds ? [...new Set(v.attendeeIds.filter((x) => allowed.has(x) || came.has(x)))] : [...came]
  const claim = await prisma.workMeeting.updateMany({ where: { id, state: 'PREPARED' }, data: { state: 'DONE', notes: v.notes?.trim() || null, attendeeIds } })
  if (!claim.count) throw new WorkError('INVALID', 'This meeting is already closed · الاجتماع ده اتقفل قبل كده')
  let order = 0
  for (const d of v.decisions) {
    const t = await saveTask(user, null, { title: d.title, assigneeId: d.assigneeId, dueDate: d.dueDate, linkType: 'MEETING', linkId: id })
    await prisma.workTask.update({ where: { id: t.id }, data: { order: order++ } })
  }
  return { id, decisions: v.decisions.length }
}

// ── the Friday board ──
export async function fridayBoard(user: User, places: Places, friday?: string) {
  const week = friday ? weekKey(friday) : weekKey(cairoToday()), { from, to } = weekDays(week), today = cairoToday()
  const money = checkPermission(user.role as never, 'business_growth', 'read')
  const spend = (await import('@/lib/business/engine')).seesCompanyMoney(user.role, places)
  const staff = places.all ? null : (await Promise.all(places.campusIds.map(staffOf))).flat().map((x) => x.id)
  const who = staff ? { in: staff } : undefined
  const g = places.all ? {} : { campusId: { in: places.campusIds } }
  // a running week is compared with the same days of the week before, never with a whole one
  const end = today < to ? today : to
  const [a, b, health, notes, late, doneTasks, met, ending] = await Promise.all([
    spanNumbers(places, from, end, money, spend), spanNumbers(places, addDays(from, -7), addDays(end, -7), money, spend),
    import('@/lib/crm/bodies-engine').then((m) => m.familiesHealth(user, true, places)),
    prisma.weeklyCheckin.findMany({ where: { week, blocked: { not: null }, ...(who ? { userId: who } : {}) }, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.workTask.findMany({ where: { linkType: 'MEETING', status: { not: 'DONE' }, dueDate: { lt: today }, ...(who ? { assigneeId: who } : {}) }, orderBy: { dueDate: 'asc' }, take: 10, select: { id: true, title: true, assigneeId: true, dueDate: true } }),
    prisma.workTask.count({ where: { status: 'DONE', doneAt: { gte: cairoMidnight(from), lt: cairoNextMidnight(to) }, ...(who ? { assigneeId: who } : {}) } }),
    prisma.workMeeting.count({ where: { state: 'DONE', date: { gte: from, lte: to }, ...g } }),
    prisma.classSection.findMany({ where: { status: 'ACTIVE', expectedEndDate: { gte: new Date(`${addDays(to, 1)}T00:00:00.000Z`), lte: new Date(`${addDays(to, 7)}T00:00:00.000Z`) }, ...g }, select: { id: true, className: true, sectionName: true, expectedEndDate: true, campus: { select: { name: true } } }, orderBy: { expectedEndDate: 'asc' }, take: 10 }),
  ])
  const names = await staffNames([...notes.map((n) => n.userId), ...late.map((t) => t.assigneeId)])
  return {
    week, from, to, running: today <= to, numbers: metrics(a, b).map(withDiff),
    risk: { count: health.counts.RISK, rows: health.rows.slice(0, 5).map((r) => ({ name: r.name, child: r.children.join('، '), reasons: r.reasons.map(({ en, ar }) => ({ en, ar })) })) },
    blocked: notes.map((n) => ({ name: names.get(n.userId) ?? '—', text: n.blocked!, answered: !!n.reply })),
    late: late.map((t) => ({ id: t.id, title: t.title, who: names.get(t.assigneeId) ?? '—', dueDate: t.dueDate })), doneTasks, meetings: met,
    ending: ending.map((x) => ({ id: x.id, name: `${x.className} ${x.sectionName ?? ''}`.trim(), place: x.campus?.name ?? '', date: x.expectedEndDate?.toISOString().slice(0, 10) ?? '' })),
  }
}
export type FridayBoard = Awaited<ReturnType<typeof fridayBoard>>

/** Friday from 10:00: one message to the owner, with the three numbers that moved most. */
async function sendFriday() {
  const s = await weeklySettings(), today = cairoToday()
  if (!s.fridayOn || weekday(today) !== 5 || nowTime() < '10:00' || (await getSetting<string>('work.fridaySent', '')) === today) return 0
  await setSetting('work.fridaySent', today)
  const owners = await prisma.user.findMany({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } })
  if (!owners.length) return 0
  const b = await fridayBoard({ id: owners[0].id, role: 'SUPER_ADMIN' }, ALL_PLACES, today)
  const top = topChanges(b.numbers), line = (ar: boolean) => top.map((c) => `${ar ? c.ar : c.en}: ${c.now}${c.unit === 'pct' ? '%' : ''} (${c.diff > 0 ? '+' : ''}${c.diff})`).join(' · ')
  return notifyUsers(owners.map((o) => o.id), 'FRIDAY_BOARD', { title: 'Your Friday board', titleAr: 'لوحة الجمعة', message: line(false) || 'A quiet week — nothing moved.', messageAr: line(true) || 'أسبوع هادي — مفيش رقم اتحرك.', relatedId: b.week })
}

let last = 0
/** From the staff badges (throttled) and the daily job: the sheets of the coming hour, and the Friday message. Never throws. */
export async function weeklySweep(force = false) {
  if (!force && Date.now() - last < 5 * 60_000) return { sheets: 0, friday: 0 }
  last = Date.now()
  const s = await weeklySettings(), today = cairoToday(), now = nowTime()
  let sheets = 0
  // S2791: the meetings whose date was written by hand; their hour wins over the weekly one on that day
  const planned = await prisma.workMeeting.findMany({ where: { state: 'PLANNED', date: today }, select: { kind: true, campusId: true, meetAt: true } })
  for (const m of planned) if (nearMeeting(m.meetAt ?? '00:00', now) && (await prepareMeeting(m.kind as MeetingKind, m.campusId)).made) sheets++
  if (sheetDue(s, 'BRANCH', today, now, null)) {
    // a place with its own manager, or our own branch; partner places without one are covered by the instructors' meeting
    for (const c of await prisma.campus.findMany({ where: { isActive: true }, select: { id: true, kind: true } })) {
      if (planned.some((m) => m.campusId === c.id)) continue
      if (String(c.kind) !== 'MAIN' && !(await staffOf(c.id)).some((x) => x.role === 'BRANCH_MANAGER')) continue
      if ((await prepareMeeting('BRANCH', c.id)).made) sheets++
    }
  }
  const lastI = s.instructorsOn ? await prisma.workMeeting.findFirst({ where: { kind: 'INSTRUCTORS', date: { lt: today }, state: { not: 'PLANNED' } }, orderBy: { date: 'desc' }, select: { date: true } }) : null
  if (!planned.some((m) => m.kind === 'INSTRUCTORS') && sheetDue(s, 'INSTRUCTORS', today, now, lastI?.date ?? null) && (await prepareMeeting('INSTRUCTORS', null)).made) sheets++
  return { sheets, friday: await sendFriday() }
}
