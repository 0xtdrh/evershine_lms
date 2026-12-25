/**
 * S638 «pick-up the child safely» (owner 9/12) — engine. Server-only. Pure rules in rules.ts.
 * - family: up to 4 people who may collect him (+ photo), «may leave alone» above the pickup age;
 * - staff «session over» on a branch group → one PickupLog per child present today, family told «come and collect»;
 * - the desk: children waiting, the parents + allowed people with photos, «handed to …» (someone not on the list =
 *   the desk must call a parent first, recorded);
 * - nobody came N minutes after → the family and the branch desk are told once.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { photoMime } from '@/lib/cards/phone'
import { blockedForUser, pickupBlocked } from './blocked'
import { isBlockedPerson } from './blocked-rules'
import { ageYears, isLate, mayWalkAlone, mergePickup, needsPickup, pickupOnAt, type PickupSettings } from './rules'

export class PickupError extends Error { constructor(m: string, public code: string, public status = 400) { super(m) } }

const KEY = 'pickup.settings'
export const PICKUP_PHOTO_MAX = 200 * 1024
export async function pickupSettings(): Promise<PickupSettings> { return mergePickup(await getSetting<Partial<PickupSettings> | null>(KEY, null)) }
export async function savePickupSettings(v: Partial<PickupSettings>, userId: string) {
  const merged = mergePickup({ ...(await pickupSettings()), ...v })
  await setSetting(KEY, { on: merged.on, maxAge: merged.maxAge, alertMinutes: merged.alertMinutes, offPlaces: [...new Set(merged.offPlaces)] }, userId)
  return merged
}

const ymd = (d: Date) => d.toISOString().slice(0, 10)

/** For the «session over» button: pickup used for this group (switched on, its place not off, not online / recorded). */
export async function pickupOnForGroup(groupId: string) {
  const [set, g] = await Promise.all([pickupSettings(), prisma.classSection.findUnique({ where: { id: groupId }, select: { campusId: true, kind: true, deliveryMode: true, familyMessages: true } })])
  // ش1 (16/12): no pickup in a quiet partner group (the school hands the children over)
  return !!g && g.familyMessages !== false && g.kind !== 'RECORDED' && g.deliveryMode !== 'ONLINE' && pickupOnAt(set, g.campusId)
}

/** S2663: he must not collect the child, so he does not decide who does either. The words never say why. */
export async function mayChangePickup(userId: string, studentId: string) {
  if ((await blockedForUser(userId, [studentId])).has(studentId)) throw new PickupError('To change this, call the branch · عشان تعدّل ده، كلّم الفرع', 'ASK_BRANCH', 403)
}
const REFUSED = 'STOP: this parent must not collect the child. Do not hand over; call the manager · استنى: ولي الأمر ده ممنوع يستلم الطفل. ماتسلّموش، وكلّم المدير'

// ── family ───────────────────────────────────────────────────────────────────────────────────────────────────────

export async function familyPickup(studentId: string) {
  const [s, people, set] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { dateOfBirth: true, walksAlone: true } }),
    prisma.pickupPerson.findMany({ where: { studentId, active: true }, orderBy: { createdAt: 'asc' }, select: { id: true, name: true, relation: true, phone: true, photoMime: true } }),
    pickupSettings(),
  ])
  if (!s) throw new PickupError('Student not found', 'NOT_FOUND', 404)
  const age = ageYears(ymd(s.dateOfBirth), cairoToday())
  return {
    on: set.on, maxAge: set.maxAge, maxPeople: set.maxPeople,
    canWalkAlone: mayWalkAlone(age, set.maxAge), walksAlone: s.walksAlone && mayWalkAlone(age, set.maxAge),
    people: people.map((p) => ({ id: p.id, name: p.name, relation: p.relation, phone: p.phone, photo: p.photoMime ? `/api/pickup/photo/${p.id}` : null })),
  }
}

export async function addPerson(byUserId: string, studentId: string, v: { name: string; relation: string; phone: string }, photo: Uint8Array | null) {
  const set = await pickupSettings()
  const n = await prisma.pickupPerson.count({ where: { studentId, active: true } })
  if (n >= set.maxPeople) throw new PickupError(`At most ${set.maxPeople} people · ${set.maxPeople} أشخاص بالكتير`, 'TOO_MANY', 409)
  let mime: string | null = null
  if (photo) {
    if (photo.length > PICKUP_PHOTO_MAX) throw new PickupError('Photo too big · الصورة كبيرة', 'TOO_BIG', 413)
    mime = photoMime(photo)
    if (!mime) throw new PickupError('JPEG / PNG / WebP only · صورة بس', 'BAD_TYPE')
  }
  const p = await prisma.pickupPerson.create({ data: { studentId, ...v, createdById: byUserId, photo: photo ? Buffer.from(photo) : null, photoMime: mime }, select: { id: true } })
  return p
}

export async function removePerson(studentId: string, personId: string) {
  const r = await prisma.pickupPerson.updateMany({ where: { id: personId, studentId, active: true }, data: { active: false } })
  if (!r.count) throw new PickupError('Not found', 'NOT_FOUND', 404)
  return { ok: true }
}

export async function setWalksAlone(studentId: string, on: boolean) {
  const [s, set] = await Promise.all([prisma.student.findUnique({ where: { id: studentId }, select: { dateOfBirth: true } }), pickupSettings()])
  if (!s) throw new PickupError('Student not found', 'NOT_FOUND', 404)
  if (on && !mayWalkAlone(ageYears(ymd(s.dateOfBirth), cairoToday()), set.maxAge)) {
    throw new PickupError(`Up to ${set.maxAge} years someone must collect him · لحد ${set.maxAge} سنين لازم حد يستلمه`, 'TOO_YOUNG', 409)
  }
  await prisma.student.update({ where: { id: studentId }, data: { walksAlone: on } })
  return { walksAlone: on }
}

// ── staff: «session over» ────────────────────────────────────────────────────────────────────────────────────────

/** Children present today in a branch group → pickup rows; families told. Online / recorded groups: nothing. */
export async function endSession(byUserId: string, groupId: string) {
  const set = await pickupSettings()
  if (!set.on) throw new PickupError('Pickup is switched off · الاستلام مقفول من الإعدادات', 'OFF', 409)
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { id: true, campusId: true, kind: true, deliveryMode: true, className: true, sectionName: true, familyMessages: true } })
  if (!g) throw new PickupError('Group not found', 'NOT_FOUND', 404)
  if (g.familyMessages === false) throw new PickupError('This partner group has no pickup — the school hands the children over · الجروب ده عند جهة شريكة ومالوش استلام', 'NOT_BRANCH', 409)
  if (g.kind === 'RECORDED' || g.deliveryMode === 'ONLINE') throw new PickupError('Online / recorded groups have no pickup · الأونلاين والمسجّل مالهمش استلام', 'NOT_BRANCH', 409)
  if (!pickupOnAt(set, g.campusId)) throw new PickupError('Pickup is off in this place · الاستلام مقفول في المكان ده', 'OFF_HERE', 409)
  const day = cairoToday()
  const recs = await prisma.enrollmentAttendanceRecord.findMany({
    where: { attendanceDate: new Date(`${day}T00:00:00Z`), status: { in: ['PRESENT', 'LATE'] }, OR: [{ mode: null }, { mode: 'BRANCH' }], studentEnrollment: { classSectionId: groupId } },
    select: { studentEnrollment: { select: { student: { select: { id: true, dateOfBirth: true, walksAlone: true } } } } },
  })
  if (!recs.length) throw new PickupError('Record today\'s attendance first · سجّل حضور النهارده الأول', 'NO_ATTENDANCE', 409)
  const done = new Set((await prisma.pickupLog.findMany({ where: { classSectionId: groupId, day }, select: { studentId: true } })).map((r) => r.studentId))
  const now = new Date()
  const collect: string[] = []
  const alone: string[] = []
  for (const r of recs) {
    const s = r.studentEnrollment.student
    if (done.has(s.id)) continue
    const walks = !needsPickup(ageYears(ymd(s.dateOfBirth), day), set.maxAge, s.walksAlone)
    await prisma.pickupLog.create({ data: { studentId: s.id, classSectionId: groupId, campusId: g.campusId, day, endedById: byUserId, ...(walks ? { walkedAlone: true, handedAt: now, handedById: byUserId } : {}) } })
    ;(walks ? alone : collect).push(s.id)
  }
  const { notifyFamilies, forChild } = await import('@/lib/notifications/events')
  await notifyFamilies(collect, 'PICKUP', (s) => ({
    title: `Session over — come and collect ${s.firstName}`, titleAr: `الحصة خلصت — تعالى استلم ${s.firstName}`,
    message: `${s.firstName}'s session is over. Please collect ${forChild(s, 'him', 'her')} from the front desk.`,
    messageAr: `حصة ${s.firstName} خلصت. ${forChild(s, 'استلمه', 'استلمها')} من الاستقبال لو سمحت.`, relatedId: groupId,
  }))
  await notifyFamilies(alone, 'PICKUP', (s) => ({
    title: `${s.firstName} left on ${forChild(s, 'his', 'her')} own`, titleAr: `${s.firstName} ${forChild(s, 'مشي لوحده', 'مشيت لوحدها')}`,
    message: `The session is over and ${s.firstName} left alone, as you allowed.`, messageAr: `الحصة خلصت و${s.firstName} ${forChild(s, 'مشي لوحده', 'مشيت لوحدها')} زي ما سمحت.`, relatedId: groupId,
  }))
  return { waiting: collect.length, leftAlone: alone.length, already: done.size }
}

// ── the desk ─────────────────────────────────────────────────────────────────────────────────────────────────────

/** Today's rows the person may see: every place (all), his places, or the groups given to him (instructors). */
export async function deskList(p: { all: boolean; campusIds: string[]; groupIds: string[]; onlyGroups?: string[] }, role = 'SUPER_ADMIN') {
  // S339 / S491 (owner 8/12): the secretary sees phones hidden until «show the number» (logged); the instructor never
  const { phonesHidden, maskPhone } = await import('@/lib/sensitive/rules')
  const tel = (v: string) => (role === 'TEACHER' ? null : phonesHidden(role) ? maskPhone(v) : v)
  const day = cairoToday()
  // hunt 18/12: an instructor sees only the children of his own groups, never the whole branch
  const where = p.onlyGroups ? { day, classSectionId: { in: p.onlyGroups } } : p.all ? { day } : { day, OR: [{ campusId: { in: p.campusIds } }, { classSectionId: { in: p.groupIds } }] }
  // safety: EVERY child still waiting is listed (no cap); only the handed-over rows are capped (newest 300)
  const [waitingLogs, handedLogs] = await Promise.all([
    prisma.pickupLog.findMany({ where: { ...where, handedAt: null }, orderBy: { endedAt: 'asc' } }),
    prisma.pickupLog.findMany({ where: { ...where, handedAt: { not: null } }, orderBy: { handedAt: 'desc' }, take: 300 }),
  ])
  const logs = [...waitingLogs, ...handedLogs]
  const sids = [...new Set(logs.map((l) => l.studentId))]
  const gids = [...new Set(logs.map((l) => l.classSectionId))]
  const [students, people, groups] = await Promise.all([
    prisma.student.findMany({ where: { id: { in: sids } }, select: { id: true, firstName: true, lastName: true, profilePicture: true, guardians: { where: { isActive: true }, select: { id: true, firstName: true, lastName: true, relationship: true, phoneNumber: true } } } }),
    prisma.pickupPerson.findMany({ where: { studentId: { in: sids }, active: true }, select: { id: true, studentId: true, name: true, relation: true, phone: true, photoMime: true } }),
    prisma.classSection.findMany({ where: { id: { in: gids } }, select: { id: true, className: true, sectionName: true } }),
  ])
  // separated parents: the branch limited this parent for this child (X13 requests off) → the desk is warned
  const limitedRows = sids.length ? await prisma.guardianAccess.findMany({ where: { studentId: { in: sids }, requests: false }, select: { studentId: true, guardianId: true } }) : []
  const limited = new Set(limitedRows.map((r) => `${r.studentId}|${r.guardianId}`))
  const barred = await pickupBlocked(sids)
  const sMap = new Map(students.map((s) => [s.id, s]))
  const gMap = new Map(groups.map((g) => [g.id, `${g.className} ${g.sectionName}`.trim()]))
  return logs.map((l) => {
    const s = sMap.get(l.studentId)
    const stop = (s?.guardians ?? []).filter((g) => barred.get(l.studentId)?.has(g.id)).map((g) => ({ name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber }))
    return {
      id: l.id, studentId: l.studentId, name: s ? `${s.firstName} ${s.lastName}`.trim() : '?', photo: s?.profilePicture ?? null,
      group: gMap.get(l.classSectionId) ?? '', endedAt: l.endedAt, handedAt: l.handedAt, handedToName: l.handedToName, handedToRole: l.handedToRole,
      walkedAlone: l.walkedAlone, outsideList: l.outsideList, alerted: !!l.alertedAt,
      parents: (s?.guardians ?? []).map((g) => ({ id: g.id, name: `${g.firstName} ${g.lastName}`.trim(), relation: g.relationship, phone: tel(g.phoneNumber), limited: limited.has(`${l.studentId}|${g.id}`), blocked: !!barred.get(l.studentId)?.has(g.id) })),
      people: people.filter((p) => p.studentId === l.studentId).map((p) => ({ id: p.id, name: p.name, relation: p.relation, phone: tel(p.phone), photo: p.photoMime ? `/api/pickup/photo/${p.id}` : null, blocked: isBlockedPerson(p, stop) })),
    }
  })
}

export type HandTo = { guardianId: string } | { personId: string } | { other: { name: string; relation: string; calledParent: true; note?: string } }

/** «handed to …» — once; someone not on the list only after the desk called a parent (recorded). */
export async function handOver(byUserId: string, logId: string, to: HandTo) {
  const l = await prisma.pickupLog.findUnique({ where: { id: logId } })
  if (!l) throw new PickupError('Not found', 'NOT_FOUND', 404)
  if (l.handedAt) throw new PickupError('Already handed over · اتسلّم خلاص', 'DONE', 409)
  // S2663: by his own name, under another door in the list, or typed as «someone else»
  const barredIds = [...((await pickupBlocked([l.studentId])).get(l.studentId) ?? [])]
  const stop = barredIds.length ? (await prisma.guardian.findMany({ where: { id: { in: barredIds } }, select: { firstName: true, lastName: true, phoneNumber: true } })).map((g) => ({ name: `${g.firstName} ${g.lastName}`, phone: g.phoneNumber })) : []
  let data: { personId?: string | null; handedToName: string; handedToRole: string; outsideList?: boolean; calledParent?: boolean; note?: string | null }
  if ('guardianId' in to) {
    if (barredIds.includes(to.guardianId)) throw new PickupError(REFUSED, 'BLOCKED', 403)
    const g = await prisma.guardian.findFirst({ where: { id: to.guardianId, isActive: true, students: { some: { id: l.studentId } } }, select: { firstName: true, lastName: true, relationship: true } })
    if (!g) throw new PickupError('Not this child\'s parent · مش ولي أمر الطفل ده', 'NOT_ALLOWED', 403)
    data = { handedToName: `${g.firstName} ${g.lastName}`.trim(), handedToRole: g.relationship }
  } else if ('personId' in to) {
    const p = await prisma.pickupPerson.findFirst({ where: { id: to.personId, studentId: l.studentId, active: true }, select: { id: true, name: true, relation: true, phone: true } })
    if (!p) throw new PickupError('Not on the list · مش في القايمة', 'NOT_ALLOWED', 403)
    if (isBlockedPerson(p, stop)) throw new PickupError(REFUSED, 'BLOCKED', 403)
    data = { personId: p.id, handedToName: p.name, handedToRole: p.relation }
  } else {
    if (isBlockedPerson({ name: to.other.name }, stop)) throw new PickupError(REFUSED, 'BLOCKED', 403)
    if (to.other.calledParent !== true) throw new PickupError('Call a parent first · كلّم ولي الأمر الأول', 'CALL_PARENT', 409)
    data = { handedToName: to.other.name, handedToRole: to.other.relation, outsideList: true, calledParent: true, note: to.other.note ?? null }
  }
  // updateMany with handedAt null = two desks tapping at once → only one wins
  const r = await prisma.pickupLog.updateMany({ where: { id: logId, handedAt: null }, data: { ...data, handedAt: new Date(), handedById: byUserId } })
  if (!r.count) throw new PickupError('Already handed over · اتسلّم خلاص', 'DONE', 409)
  if (data.outsideList) {
    const { notifyFamilies } = await import('@/lib/notifications/events')
    await notifyFamilies([l.studentId], 'PICKUP', (s) => ({
      title: `${s.firstName} was handed to ${data.handedToName}`, titleAr: `${s.firstName} اتسلّم لـ ${data.handedToName}`,
      message: `After a call with a parent, the desk handed ${s.firstName} to ${data.handedToName} (${data.handedToRole}).`,
      messageAr: `بعد مكالمة مع ولي الأمر، الاستقبال سلّم ${s.firstName} لـ ${data.handedToName} (${data.handedToRole}).`, relatedId: l.id,
    }))
  }
  return { ok: true }
}

// ── nobody came ──────────────────────────────────────────────────────────────────────────────────────────────────

let lastSweep = 0
/** From the badge poll (throttled 1 min): children still waiting N minutes after «session over» → family + desk, once. */
export async function pickupLateSweep(now = new Date()) {
  if (now.getTime() - lastSweep < 60_000) return 0
  lastSweep = now.getTime()
  const set = await pickupSettings()
  if (!set.on) return 0
  const since = new Date(now.getTime() - set.alertMinutes * 60_000)
  const rows = await prisma.pickupLog.findMany({ where: { handedAt: null, alertedAt: null, endedAt: { lte: since }, day: cairoToday(now) }, take: 100 })
  const late = rows.filter((r) => isLate(r, now, set.alertMinutes))
  if (!late.length) return 0
  const { notifyFamilies, notifyUsers, placeDeskUserIds, forChild } = await import('@/lib/notifications/events')
  let n = 0
  for (const l of late) {
    const r = await prisma.pickupLog.updateMany({ where: { id: l.id, alertedAt: null }, data: { alertedAt: now } })
    if (!r.count) continue
    n++
    await notifyFamilies([l.studentId], 'PICKUP_LATE', (s) => ({
      title: `${s.firstName} is still waiting`, titleAr: `${s.firstName} لسه ${forChild(s, 'مستني', 'مستنية')}`,
      message: `The session ended ${set.alertMinutes} minutes ago and nobody collected ${s.firstName} yet.`,
      messageAr: `الحصة خلصت من ${arCount(set.alertMinutes, AR_NOUN.minute)} ولسه محدش استلم ${s.firstName}.`, relatedId: l.id,
    }))
    await notifyUsers(await placeDeskUserIds(l.campusId), 'PICKUP_LATE', {
      title: 'A child is still waiting', titleAr: 'طفل لسه مستني حد يستلمه', message: `Nobody collected a child ${set.alertMinutes} minutes after the session.`,
      messageAr: `محدش استلم طفل بعد ${arCount(set.alertMinutes, AR_NOUN.minute)} من نهاية الحصة. شوف شاشة الاستلام.`, relatedId: l.id,
    })
  }
  return n
}
