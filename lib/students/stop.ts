/** S2665: why a child stopped — reading, writing, confirming (server only). Rules: ./stop-rules.ts. */
import type { AcademicEnrollmentStatus, EnrollmentStatus } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { visibleStudentIds } from '@/lib/places/server'
import type { Places } from '@/lib/places/rules'
import { failedQuietly } from '@/lib/errors/quiet'
import { isStopManager, stopMutes, type StopKind } from './stop-rules'

export class StopError extends Error { constructor(m: string, public code: string, public status = 409) { super(m) } }

export async function stopKinds(studentIds: string[]): Promise<Map<string, StopKind>> {
  const ids = [...new Set(studentIds.filter(Boolean))]
  if (!ids.length) return new Map()
  return new Map((await prisma.studentStop.findMany({ where: { studentId: { in: ids } }, select: { studentId: true, kind: true } })).map((r) => [r.studentId, r.kind as StopKind]))
}
/** Is nothing said about this child any more? (written by the front desk counts before the manager confirms) */
export const isDeceased = async (studentId: string | null | undefined) => !!studentId && (await stopKinds([studentId])).get(studentId) === 'DECEASED'
export const deceasedIds = async () => (await prisma.studentStop.findMany({ where: { kind: 'DECEASED' }, select: { studentId: true } })).map((r) => r.studentId)
/** These students without the ones this message must not be about. */
export async function mayHear(studentIds: string[], key: string): Promise<string[]> {
  const kinds = await stopKinds(studentIds)
  return studentIds.filter((id) => !stopMutes(kinds.get(id), key))
}
/** A family message with no child's name (an event invitation): a child of theirs says «no contact». */
export async function familyMuted(guardianId: string, key: string): Promise<boolean> {
  if (!stopMutes('NO_CONTACT', key)) return false
  const kids = await prisma.student.findMany({ where: { guardians: { some: { id: guardianId } } }, select: { id: true } })
  return !!kids.length && [...(await stopKinds(kids.map((k) => k.id))).values()].includes('NO_CONTACT')
}

export async function stopOf(studentId: string) {
  const r = await prisma.studentStop.findUnique({ where: { studentId } })
  if (!r) return null
  const by = await prisma.user.findUnique({ where: { id: r.byId }, select: { displayName: true, email: true } })
  return { kind: r.kind as StopKind, state: r.state, note: r.note, createdAt: r.createdAt, by: by?.displayName || by?.email.split('@')[0] || null }
}

interface Before { isActive: boolean; enrollmentStatus: EnrollmentStatus; user: boolean; enrollments: { id: string; status: AcademicEnrollmentStatus; reason: string | null }[] }

/** Take the child out of the running groups and switch the account off, remembering exactly what was there. */
async function switchOff(studentId: string, write: (before: Before) => { kind: StopKind; state: string; note: string | null; byId: string; confirmedById: string | null }) {
  await prisma.$transaction(async (tx) => {
    const s = await tx.student.findUniqueOrThrow({ where: { id: studentId }, select: { isActive: true, enrollmentStatus: true, userId: true, user: { select: { isActive: true } } } })
    const en = await tx.studentEnrollment.findMany({ where: { studentId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, select: { id: true, status: true, withdrawalReason: true } })
    const before: Before = { isActive: s.isActive, enrollmentStatus: s.enrollmentStatus, user: s.user?.isActive ?? false, enrollments: en.map((e) => ({ id: e.id, status: e.status, reason: e.withdrawalReason })) }
    const row = write(before)
    await tx.studentStop.upsert({ where: { studentId }, create: { studentId, ...row, before: before as never }, update: { ...row, before: before as never, createdAt: new Date() } })
    await tx.studentEnrollment.updateMany({ where: { id: { in: en.map((e) => e.id) } }, data: { status: 'WITHDRAWN', withdrawalReason: 'STUDENT_STOPPED' } })
    await tx.student.update({ where: { id: studentId }, data: { isActive: false, enrollmentStatus: 'WITHDRAWN' } })
    if (s.userId) await tx.user.update({ where: { id: s.userId }, data: { isActive: false } })
  }, { timeout: 20_000 })
}

async function switchBack(studentId: string, before: Before) {
  await prisma.$transaction(async (tx) => {
    for (const e of before.enrollments) await tx.studentEnrollment.updateMany({ where: { id: e.id, status: 'WITHDRAWN', withdrawalReason: 'STUDENT_STOPPED' }, data: { status: e.status, withdrawalReason: e.reason } })
    const s = await tx.student.update({ where: { id: studentId }, data: { isActive: before.isActive, enrollmentStatus: before.enrollmentStatus }, select: { userId: true } })
    if (s.userId) await tx.user.update({ where: { id: s.userId }, data: { isActive: before.user } })
    await tx.studentStop.deleteMany({ where: { studentId } })
  }, { timeout: 20_000 })
}

/** What cannot be undone waits for the manager: the queues he stood in and his open bookings (nobody is told). */
async function closeQueues(studentId: string, userId: string) {
  try {
    await prisma.courseBooking.updateMany({ where: { studentId, status: { in: ['REVIEW', 'PLACEMENT', 'HOLD', 'WAITING'] } }, data: { status: 'CANCELLED' } })
    await (await import('@/lib/waiting/engine')).studentLeft(studentId, userId)
  } catch (e) { failedQuietly('STUDENT_STOP_QUEUES', e) }
}
const log = (userId: string, studentId: string, changes: object) => prisma.auditLog.create({ data: { userId, action: 'UPDATE', entityType: 'StudentStop', entityId: studentId, changes: changes as never } })

export async function recordStop(user: { id: string; role: string }, studentId: string, v: { kind: StopKind; note?: string | null }) {
  const now = await prisma.studentStop.findUnique({ where: { studentId } })
  if (now?.kind === 'DECEASED') throw new StopError('Already written: a manager decides · متسجّل بالفعل: المدير اللي يقرر', 'ALREADY')
  const note = v.note?.trim().slice(0, 300) || null
  if (v.kind !== 'DECEASED') {
    const row = { kind: v.kind, state: 'CONFIRMED', note, byId: user.id, confirmedById: null }
    await prisma.studentStop.upsert({ where: { studentId }, create: { studentId, ...row }, update: { ...row, createdAt: new Date() } })
  } else {
    const manager = isStopManager(user.role)
    await switchOff(studentId, () => ({ kind: 'DECEASED', state: manager ? 'CONFIRMED' : 'PENDING', note, byId: user.id, confirmedById: manager ? user.id : null }))
    if (manager) await closeQueues(studentId, user.id)
    else {
      const s = await prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true } })
      const { managerUserIds, notifyUsers } = await import('@/lib/notifications/events')
      await notifyUsers(await managerUserIds(s?.campusId), 'STUDENT_REQUEST', {
        title: 'A student record needs you to confirm it', titleAr: 'ملف طالب محتاج تأكيدك', relatedId: studentId,
        message: 'The front desk wrote something on a student file. Please open it and confirm.', messageAr: 'السكرتارية سجّلت حاجة في ملف طالب. افتح «طلبات الطلاب» وأكّدها.',
      }, { campusId: s?.campusId })
    }
  }
  await log(user.id, studentId, { stop: v.kind, note })
  return stopOf(studentId)
}

/** Manager: true → confirmed; not true → everything goes back as it was. */
export async function decideStop(user: { id: string }, studentId: string, yes: boolean) {
  const row = await prisma.studentStop.findUnique({ where: { studentId } })
  if (!row || row.kind !== 'DECEASED') throw new StopError('Nothing to confirm · مفيش حاجة تتأكد', 'NOTHING', 404)
  if (yes) {
    const r = await prisma.studentStop.updateMany({ where: { studentId, state: 'PENDING' }, data: { state: 'CONFIRMED', confirmedById: user.id } })
    if (!r.count) throw new StopError('Already confirmed · متأكد بالفعل', 'ALREADY')
    await closeQueues(studentId, user.id)
  } else await switchBack(studentId, row.before as unknown as Before)
  await log(user.id, studentId, { stop: 'DECEASED', confirmed: yes })
}

/** MOVED / PAUSED / NO_CONTACT taken off (he is back, or the family wants to hear from us again). */
export async function clearStop(user: { id: string }, studentId: string) {
  const r = await prisma.studentStop.deleteMany({ where: { studentId, kind: { not: 'DECEASED' } } })
  if (!r.count) throw new StopError('Nothing to take off · مفيش حاجة تتشال', 'NOTHING', 404)
  await log(user.id, studentId, { stop: null })
}

/** Written by the front desk, waiting for a manager of these places. */
export async function pendingStops(places: Places) {
  const rows = await prisma.studentStop.findMany({ where: { kind: 'DECEASED', state: 'PENDING' }, orderBy: { createdAt: 'asc' } })
  if (!rows.length) return []
  const mine = await visibleStudentIds(places)
  const list = rows.filter((r) => !mine || mine.includes(r.studentId))
  const names = new Map((await prisma.student.findMany({ where: { id: { in: list.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } })).map((s) => [s.id, `${s.firstName} ${s.lastName}`.trim()]))
  return list.map((r) => ({ studentId: r.studentId, name: names.get(r.studentId) ?? '?', note: r.note, createdAt: r.createdAt }))
}
