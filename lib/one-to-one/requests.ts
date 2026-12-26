/**
 * a02 M3 batch 2 — parent requests for a One-to-One and the offers to instructors. Server-only. Rules: request-rules.ts.
 * The parent's child and the instructor's own offer are checked here; staff use their places.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { withNamedLock } from '@/lib/db/named-lock'
import { getOneToOneSettings, saveOneToOneSettings } from './settings'
import { loadPlaces, requestPlaces, allowsCampus } from '@/lib/places/server'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { getTeacherByUserId } from '@/lib/academic/teacher-scope'
import { isLevelOfferedIn } from '@/lib/delivery/catalog'
import { notifyFamilies, notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { ageOn, cairoYmd } from '@/lib/dates/cairo'
import { OneToOneError, areSiblings, createOneToOne, instructorsFor, listPrices, pickRooms, type SlotInput } from './engine'
import { pickPrice, type Plan } from './rules'
import { withInstructor } from '@/lib/teachers/instructor-lock'
import { nextCandidate, type OneToOneSettings } from './request-rules'

type Who = { id: string; role: string; campusId?: string | null }
export { getOneToOneSettings, saveOneToOneSettings }

const triedOf = (v: unknown): string[] => (Array.isArray(v) ? (v as string[]) : [])
const slotsOf = (v: unknown): SlotInput[] => (Array.isArray(v) ? (v as SlotInput[]) : [])
const WHEN = (slots: SlotInput[]) => slots.map((s) => `${['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'][s.dayOfWeek]} ${s.time}`).join(', ')
const WHEN_AR = (slots: SlotInput[]) => slots.map((s) => `${['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت'][s.dayOfWeek]} ${s.time}`).join('، ')

async function studentIdsOf(r: { studentId: string; siblingId: string | null }) { return [r.studentId, ...(r.siblingId ? [r.siblingId] : [])] }

async function levelLabel(levelId: string) {
  const l = await prisma.level.findUnique({ where: { id: levelId }, select: { name: true, subject: { select: { name: true } } } })
  return l ? `${l.subject?.name ?? ''} — ${l.name}` : ''
}

// ── the parent ──────────────────────────────────────────────────────────────────────────────────────────────

async function assertChild(userId: string, studentId: string) {
  const kids = await getChildrenForGuardianUser(userId, 'REQUESTS') // X13: requests switched off for this parent → refused
  if (!kids.some((k) => k.id === studentId)) throw new OneToOneError('This is not your child', 403)
  return kids
}

/** What a parent may ask for: levels of the child's place with a One-to-One price, siblings, own requests. */
export async function portalOptions(userId: string, studentId: string) {
  const kids = await assertChild(userId, studentId)
  const settings = await getOneToOneSettings()
  const student = await prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true, dateOfBirth: true, deliveryMode: true, campus: { select: { kind: true } } } })
  if (!student) throw new OneToOneError('Student not found', 404)
  const prices = await listPrices()
  const here = prices.filter((p) => p.scopeKey === student.campusId || p.scopeKey === 'ALL')
  const levelIds = [...new Set(here.map((p) => p.levelId))]
  const levels = await prisma.level.findMany({ where: { id: { in: levelIds }, isActive: true }, select: { id: true, name: true, order: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] })
  const offered = []
  for (const l of levels) {
    if (!(await isLevelOfferedIn(l.id, student.campusId))) continue
    const rows = here.filter((p) => p.levelId === l.id)
    // the place's row wins for the same plan + size
    const key = (p: (typeof rows)[number]) => `${p.plan}|${p.plan === 'SESSION' ? 1 : p.sessions}`
    const own = new Set(rows.filter((p) => p.scopeKey !== 'ALL').map(key))
    const plans = rows.filter((p) => p.scopeKey !== 'ALL' || !own.has(key(p))).map((p) => ({ plan: p.plan, sessions: p.sessions, price: p.price, siblingPrice: p.siblingPrice, minutes: p.minutes }))
    offered.push({ id: l.id, name: l.name, course: l.subject?.name ?? '', plans })
  }
  const dob = student.dateOfBirth
  const age = dob ? ageOn(dob, cairoYmd()) : null
  return {
    open: settings.portalOpen, genderPreference: settings.genderPreference, parentPicksInstructor: settings.parentPicksInstructor, parentPresentUnderAge: settings.parentPresentUnderAge,
    age, levels: offered,
    // S893 (owner 15/12): a child whose place is online starts the request «online», not «in the branch»
    online: student.campus?.kind === 'ONLINE' || String(student.deliveryMode) === 'ONLINE',
    siblings: kids.filter((k) => k.id !== studentId).map((k) => ({ id: k.id, name: `${k.firstName} ${k.lastName}`.trim() })),
    requests: await parentRequests(userId),
  }
}

/** Can this time be served? How many instructors are free (names only if the setting allows). */
export async function portalCheck(userId: string, i: { studentId: string; levelId: string; slots: SlotInput[] }) {
  await assertChild(userId, i.studentId)
  const student = await prisma.student.findUnique({ where: { id: i.studentId }, select: { campusId: true } })
  const free = student ? await instructorsFor({ campusId: student.campusId, levelId: i.levelId, slots: i.slots }) : []
  const s = await getOneToOneSettings()
  return { available: free.length, teachers: s.parentPicksInstructor ? free : [] }
}

export async function parentRequests(userId: string) {
  const kids = await getChildrenForGuardianUser(userId)
  const ids = kids.map((k) => k.id)
  if (!ids.length) return []
  const rows = await prisma.oneToOneRequest.findMany({ where: { studentId: { in: ids } }, orderBy: { createdAt: 'desc' }, take: 30 })
  const name = new Map(kids.map((k) => [k.id, `${k.firstName} ${k.lastName}`.trim()]))
  const out = []
  for (const r of rows) {
    out.push({
      id: r.id, state: r.state, plan: r.plan, sessions: r.sessions, slots: r.slots, level: await levelLabel(r.levelId), createdAt: r.createdAt,
      students: [name.get(r.studentId) ?? '', ...(r.siblingId ? [name.get(r.siblingId) ?? ''] : [])],
    })
  }
  return out
}

export interface RequestInput { studentId: string; siblingId?: string | null; levelId: string; plan: Plan; sessions?: number | null; slots: SlotInput[]; preferredTeacherId?: string | null; preferGender?: 'MALE' | 'FEMALE' | null; note?: string | null }

/** One request at a time for a child: two parents asking at the same moment both saw «no open request» and made two. */
export async function createRequest(userId: string, i: RequestInput) {
  const kids = await assertChild(userId, i.studentId) // before the lock: a stranger never holds a child's lock
  // a pair holds both children, always in the same order: «A with B» and «B with A» meet too
  const ids = kidsIn(i).filter((id) => kids.some((k) => k.id === id)).sort()
  const locked = (n: number): Promise<Awaited<ReturnType<typeof createRequestOnce>>> => (n === ids.length ? createRequestOnce(userId, i)
    : withNamedLock(`tn-o2o-ask:${ids[n]}`, () => locked(n + 1), () => { throw new OneToOneError('A request for this child is being sent right now, try again · فيه طلب للطفل ده بيتبعت دلوقتي، جرّب تاني', 409, 'BUSY') }, 20))
  return locked(0)
}
const kidsIn = (i: { studentId: string; siblingId?: string | null }) => [...new Set([i.studentId, ...(i.siblingId ? [i.siblingId] : [])])]

/** Refused at once when no instructor is free then. */
async function createRequestOnce(userId: string, i: RequestInput) {
  const settings = await getOneToOneSettings()
  if (!settings.portalOpen) throw new OneToOneError('Booking from the portal is closed. Please call the branch. · الحجز من البوابة مقفول، كلم الفرع.', 409, 'PORTAL_CLOSED')
  const kids = await assertChild(userId, i.studentId)
  if (i.siblingId) {
    if (!kids.some((k) => k.id === i.siblingId) || i.siblingId === i.studentId || !(await areSiblings(i.studentId, i.siblingId))) throw new OneToOneError('These two are not siblings', 409, 'NOT_SIBLINGS')
  }
  if (!i.slots.length) throw new OneToOneError('Choose the weekly time')
  const student = await prisma.student.findUnique({ where: { id: i.studentId }, select: { campusId: true } })
  if (!student) throw new OneToOneError('Student not found', 404)
  if (!pickPrice(await listPrices(i.levelId), student.campusId, i.plan, i.plan === 'SESSION' ? null : i.sessions ?? null)) throw new OneToOneError('This level has no One-to-One price for this plan · المستوى ده مالوش سعر للنظام ده', 409, 'NO_PRICE')
  const open = await prisma.oneToOneRequest.count({ where: { OR: [{ studentId: { in: kidsIn(i) } }, { siblingId: { in: kidsIn(i) } }], levelId: i.levelId, state: { in: ['OFFERED', 'NO_TEACHER'] } } })
  if (open) throw new OneToOneError('A request for this level is already waiting · فيه طلب للمستوى ده مستني', 409, 'ALREADY_ASKED')
  const gender = settings.genderPreference ? i.preferGender ?? null : null
  const free = await instructorsFor({ campusId: student.campusId, levelId: i.levelId, slots: i.slots, gender })
  if (!free.length) throw new OneToOneError('No instructor is free at this time. Please choose another time. · مفيش مدرب فاضي في الميعاد ده، اختار ميعاد تاني.', 409, 'NO_TEACHER')
  const r = await prisma.oneToOneRequest.create({
    data: {
      studentId: i.studentId, siblingId: i.siblingId || null, campusId: student.campusId, levelId: i.levelId, plan: i.plan, sessions: i.sessions ?? null,
      slots: i.slots as unknown as Prisma.InputJsonValue, preferredTeacherId: settings.parentPicksInstructor ? i.preferredTeacherId || null : null, preferGender: gender, note: i.note?.slice(0, 300) || null, requestedById: userId,
    },
  })
  await advance(r.id, settings)
  return prisma.oneToOneRequest.findUniqueOrThrow({ where: { id: r.id }, select: { id: true, state: true, groupId: true } })
}

export async function cancelByParent(userId: string, id: string) {
  const r = await prisma.oneToOneRequest.findUnique({ where: { id } })
  if (!r) throw new OneToOneError('Request not found', 404)
  await assertChild(userId, r.studentId)
  if (!(await close(id))) throw new OneToOneError('This request cannot be cancelled now · الطلب ده ماينفعش يتلغي دلوقتي', 409)
}

// ── one change at a time (S2625) ────────────────────────────────────────────────────────────────────────────
// Booking takes a while (group, invoices). A cancel, a «no» or a passed deadline in the middle answered «done» and the booking then
// wrote over it. Whoever changes a request holds its lock; whoever comes second sees the new state and is refused.
// Never call advance() / finish() inside it: they take the same lock.

const OPEN = { state: { in: ['OFFERED', 'NO_TEACHER'] } }
const busy = () => { throw new OneToOneError('Being booked right now, try again · بيتحجز دلوقتي، جرّب تاني', 409, 'BUSY') }
const holding = <T>(id: string, fn: () => Promise<T>) => withNamedLock(`tn-o2o-r:${id}`, fn, busy, 20)

/** false = it was booked or closed before. */
const close = async (id: string) => (await holding(id, () => prisma.oneToOneRequest.updateMany({ where: { id, ...OPEN }, data: { state: 'CANCELLED', teacherId: null, expiresAt: null } }))).count > 0

/** Takes the offer away from this instructor (he said no, he is not free any more). false = it is not his any more. */
const passOn = async (id: string, teacherId: string, tried: string[]) => (await holding(id, () => prisma.oneToOneRequest.updateMany({ where: { id, state: 'OFFERED', teacherId }, data: { tried: [...tried, teacherId], teacherId: null, expiresAt: null } }))).count > 0

// ── the chain ───────────────────────────────────────────────────────────────────────────────────────────────

/** Ask the next instructor; with "assign without asking" book at once; nobody left → the staff place it. */
async function advance(id: string, settings?: OneToOneSettings) {
  const s = settings ?? (await getOneToOneSettings())
  const r = await prisma.oneToOneRequest.findUnique({ where: { id } })
  if (!r || (r.state !== 'OFFERED' && r.state !== 'NO_TEACHER')) return
  const slots = slotsOf(r.slots)
  const free = (await instructorsFor({ campusId: r.campusId, levelId: r.levelId, slots, gender: r.preferGender })).map((t) => t.id)
  const tried = triedOf(r.tried)
  const next = nextCandidate(free, tried, r.preferredTeacherId)
  if (!next) {
    const waits = await prisma.oneToOneRequest.updateMany({ where: { id, ...OPEN, teacherId: null }, data: { state: 'NO_TEACHER', expiresAt: null } })
    if (!waits.count) return // cancelled or booked meanwhile
    const staff = await usersWithPermission('one_to_one', 'create', r.campusId)
    await notifyUsers(staff, 'ONE_TO_ONE_REQUEST', { title: 'One-to-One request needs an instructor', message: `${await levelLabel(r.levelId)} · ${WHEN(slots)}`, titleAr: 'طلب One-to-One محتاج مدرب', messageAr: `${await levelLabel(r.levelId)} · ${WHEN_AR(slots)}`, relatedId: id })
    return
  }
  if (s.assignWithoutAsking) {
    try { await finish(id, next, r.requestedById) } catch (e) {
      if (!(e instanceof OneToOneError)) throw e
      await prisma.oneToOneRequest.update({ where: { id }, data: { tried: [...tried, next] } })
      await advance(id, s)
    }
    return
  }
  const expiresAt = new Date(Date.now() + s.replyHours * 3_600_000)
  const offered = await prisma.oneToOneRequest.updateMany({ where: { id, ...OPEN, teacherId: null }, data: { state: 'OFFERED', teacherId: next, expiresAt } })
  if (!offered.count) return // cancelled or booked meanwhile
  const t = await prisma.teacher.findUnique({ where: { id: next }, select: { userId: true } })
  await notifyUsers([t?.userId], 'ONE_TO_ONE_OFFER', {
    title: 'New One-to-One request', message: `${await levelLabel(r.levelId)} · ${WHEN(slots)}. Please answer within ${s.replyHours} hours.`,
    titleAr: 'طلب One-to-One جديد', messageAr: `${await levelLabel(r.levelId)} · ${WHEN_AR(slots)}. رد في خلال ${arCount(s.replyHours, AR_NOUN.hour)}.`, relatedId: id,
  })
}

/** Book it with this instructor and tell the family. */
type FinishOpts = { force?: boolean; teacherRate?: number | null; /** the instructor's own answer: the offer must still be his */ own?: boolean }
async function finish(id: string, teacherId: string, actorId: string, opts: FinishOpts = {}) {
  return withInstructor(teacherId, () => holding(id, () => finishOnce(id, teacherId, actorId, opts)), busy)
}

async function finishOnce(id: string, teacherId: string, actorId: string, opts: FinishOpts = {}) {
  const r = await prisma.oneToOneRequest.findUniqueOrThrow({ where: { id } })
  if (r.state !== 'OFFERED' && r.state !== 'NO_TEACHER') throw new OneToOneError('This request is closed · الطلب ده اتقفل', 409, 'OFFER_GONE')
  if (opts.own && r.teacherId !== teacherId) throw new OneToOneError('This offer is no longer yours · العرض ده مبقاش ليك', 409, 'OFFER_GONE')
  const ids = await studentIdsOf(r)
  const made = await createOneToOne({
    studentIds: ids, campusId: r.campusId, levelId: r.levelId, plan: r.plan as Plan, sessions: r.sessions, teacherId, teacherRate: opts.teacherRate,
    slots: await pickRooms(r.campusId, slotsOf(r.slots), ids.length),
  }, actorId, { sibling: ids.length === 2, force: !!opts.force })
  await prisma.oneToOneRequest.update({ where: { id }, data: { state: 'BOOKED', teacherId, expiresAt: null, groupId: made.groupId } })
  const t = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { firstName: true, lastName: true } })
  const who = `${t?.firstName ?? ''} ${t?.lastName ?? ''}`.trim()
  const slots = slotsOf(r.slots)
  await notifyFamilies(ids, 'ONE_TO_ONE_BOOKED', (s) => ({
    title: 'One-to-One booked', message: `${s.firstName}: ${WHEN(slots)} with ${who}. The invoice is in your account.`,
    titleAr: 'One-to-One اتحجز', messageAr: `${s.firstName}: ${WHEN_AR(slots)} مع ${who}. الفاتورة في حسابك.`, relatedId: id,
  }))
  return made
}

/** Offers nobody answered in time go to the next instructor (runs from the badge poll and the daily job). */
export async function sweepOffers() {
  const late = await prisma.oneToOneRequest.findMany({ where: { state: 'OFFERED', expiresAt: { lt: new Date() } }, select: { id: true, teacherId: true, tried: true }, take: 50 })
  for (const r of late) {
    // being answered right now → left alone: the next look moves it if it is still open
    const moved = await withNamedLock(`tn-o2o-r:${r.id}`, () => prisma.oneToOneRequest.updateMany({
      where: { id: r.id, state: 'OFFERED', teacherId: r.teacherId, expiresAt: { lt: new Date() } },
      data: { tried: [...triedOf(r.tried), ...(r.teacherId ? [r.teacherId] : [])], teacherId: null, expiresAt: null },
    }), () => ({ count: 0 }), 0)
    if (moved.count) await advance(r.id)
  }
  return late.length
}

// ── the instructor ──────────────────────────────────────────────────────────────────────────────────────────

export async function myOffers(userId: string) {
  await sweepOffers()
  const t = await getTeacherByUserId(userId)
  if (!t) return []
  const rows = await prisma.oneToOneRequest.findMany({ where: { teacherId: t.id, state: 'OFFERED' }, orderBy: { expiresAt: 'asc' } })
  const out = []
  for (const r of rows) {
    const c = await prisma.campus.findUnique({ where: { id: r.campusId }, select: { name: true } })
    // first name only: the instructor sees who, not the family's details
    const kids = await prisma.student.findMany({ where: { id: { in: await studentIdsOf(r) } }, select: { firstName: true } })
    out.push({ id: r.id, level: await levelLabel(r.levelId), place: c?.name ?? '', slots: r.slots, plan: r.plan, sessions: r.sessions, expiresAt: r.expiresAt, students: kids.map((k) => k.firstName) })
  }
  return out
}

export async function answerOffer(userId: string, id: string, accept: boolean) {
  const t = await getTeacherByUserId(userId)
  const r = await prisma.oneToOneRequest.findUnique({ where: { id } })
  if (!t || !r || r.teacherId !== t.id || r.state !== 'OFFERED') throw new OneToOneError('This offer is no longer yours · العرض ده مبقاش ليك', 409, 'OFFER_GONE')
  if (r.expiresAt && r.expiresAt < new Date()) { await sweepOffers(); throw new OneToOneError('The time to answer has passed · وقت الرد عدّى', 409, 'OFFER_GONE') }
  if (accept) {
    try { await finish(id, t.id, userId, { own: true }); return { booked: true } } catch (e) {
      if (!(e instanceof OneToOneError) || e.code === 'OFFER_GONE' || e.code === 'BUSY') throw e
      // he is no longer free, or the room went: pass it on and say why
      if (await passOn(id, t.id, triedOf(r.tried))) await advance(id)
      throw e
    }
  }
  if (await passOn(id, t.id, triedOf(r.tried))) await advance(id)
  return { booked: false }
}

// ── the staff ───────────────────────────────────────────────────────────────────────────────────────────────

export async function staffRequests(user: Who, opts: { campusId?: string | null; all?: boolean }) {
  await sweepOffers()
  const places = await requestPlaces(user as never, opts.campusId ?? null)
  const scope = places.all ? {} : { campusId: { in: places.campusIds.length ? places.campusIds : ['__none__'] } }
  const rows = await prisma.oneToOneRequest.findMany({ where: { ...scope, ...(opts.all ? {} : { state: { in: ['OFFERED', 'NO_TEACHER'] } }) }, orderBy: { createdAt: 'desc' }, take: 200 })
  const out = []
  for (const r of rows) {
    const [kids, campus, teacher] = await Promise.all([
      prisma.student.findMany({ where: { id: { in: await studentIdsOf(r) } }, select: { id: true, firstName: true, lastName: true } }),
      prisma.campus.findUnique({ where: { id: r.campusId }, select: { name: true } }),
      r.teacherId ? prisma.teacher.findUnique({ where: { id: r.teacherId }, select: { firstName: true, lastName: true } }) : null,
    ])
    out.push({
      id: r.id, state: r.state, plan: r.plan, sessions: r.sessions, slots: r.slots, note: r.note, expiresAt: r.expiresAt, createdAt: r.createdAt, campusId: r.campusId, levelId: r.levelId, groupId: r.groupId,
      level: await levelLabel(r.levelId), place: campus?.name ?? '', teacher: teacher ? `${teacher.firstName} ${teacher.lastName}`.trim() : null, triedCount: triedOf(r.tried).length,
      students: kids.map((k) => ({ id: k.id, name: `${k.firstName} ${k.lastName}`.trim() })),
    })
  }
  return out
}

async function assertStaffRequest(user: Who, id: string) {
  const r = await prisma.oneToOneRequest.findUnique({ where: { id } })
  if (!r) throw new OneToOneError('Request not found', 404)
  if (!allowsCampus(await loadPlaces(user as never), r.campusId)) throw new OneToOneError('This request is not in your places', 403)
  if (r.state !== 'OFFERED' && r.state !== 'NO_TEACHER') throw new OneToOneError('This request is closed', 409)
  return r
}

/** Staff choose the instructor themselves (no asking). */
export async function staffAssign(user: Who, id: string, teacherId: string, opts: { force?: boolean; teacherRate?: number | null }) {
  await assertStaffRequest(user, id)
  return finish(id, teacherId, user.id, { force: !!opts.force && user.role === 'SUPER_ADMIN', teacherRate: opts.teacherRate })
}

export async function staffCancel(user: Who, id: string) {
  const r = await assertStaffRequest(user, id)
  if (!(await close(id))) throw new OneToOneError('This request is closed · الطلب ده اتقفل', 409, 'OFFER_GONE')
  await notifyFamilies(await studentIdsOf(r), 'ONE_TO_ONE_BOOKED', (s) => ({
    title: 'One-to-One request closed', message: `${s.firstName}: the request was closed. Please call the branch.`, titleAr: 'طلب One-to-One اتقفل', messageAr: `${s.firstName}: الطلب اتقفل، كلم الفرع.`, relatedId: id,
  }))
}
