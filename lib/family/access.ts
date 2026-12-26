/**
 * X13 (owner 29/11): separated parents. One parent × child may have areas switched off by the branch:
 *   MONEY    — invoices, payments, wallet, receipts, money notifications
 *   LEARNING — attendance, reports, session reports, lessons, homework, results
 *   MEDIA    — the child's photos / videos (album, gallery, profile media)
 *   REQUESTS — freeze / stop / change requests, «continuing next month?» answers
 * No row = everything on (the normal case). `payer` = money notifications go to that parent only.
 */

import { prisma } from '@/lib/prisma'
import { PICKUP_EVENTS } from '@/lib/pickup/blocked-rules'

export type Area = 'MONEY' | 'LEARNING' | 'MEDIA' | 'REQUESTS'
export interface Areas { money: boolean; learning: boolean; media: boolean; requests: boolean; payer: boolean; /** S2663: must not collect the child */ noPickup?: boolean }
export const ALL_ON: Areas = { money: true, learning: true, media: true, requests: true, payer: false }
const FIELD: Record<Area, keyof Areas> = { MONEY: 'money', LEARNING: 'learning', MEDIA: 'media', REQUESTS: 'requests' }

/** Money notification keys (only the payer / parents allowed money get them). */
export const MONEY_EVENTS = new Set(['NEXT_MONTH_MONEY', 'INVOICE_NEW', 'WALLET_PAYMENT', 'LOW_BALANCE', 'PAYMENT_VOIDED', 'REFUND_DONE', 'INSTALLMENT_DUE', 'INVOICE_DUE_SOON', 'LESSONS_LOCK'])
/** Learning notification keys. */
export const LEARNING_EVENTS = new Set(['WEEKLY_DIGEST', 'ATTENDANCE_ABSENT', 'ATTENDANCE_LATE', 'REPORT_READY', 'SESSION_REPORT', 'RESULT_PUBLISHED', 'ASSIGNMENT_NEW', 'ASSIGNMENT_DUE', 'ASSIGNMENT_GRADED', 'PERFECT_ATTENDANCE',
  // 9/12 hunt: newer learning events that were reaching a parent with learning switched off
  'EXCUSE_DECIDED', 'CERTIFICATE_ISSUED', 'LESSON_OPENED', 'LESSONS_OPEN', 'PLATFORM_INACTIVE', 'BUILD_PHOTO_REVIEWED'])
export const MEDIA_EVENTS = new Set(['PROFILE_UPDATE', 'PROFILE_RECAP', 'SESSION_PHOTOS'])
/** Requests the parent answers / asked (9/12): a parent with requests off is not asked «continuing?» nor told decisions. */
export const REQUEST_EVENTS = new Set(['RENEWAL_REQUEST', 'STUDENT_REQUEST_DECIDED', 'GROUP_GATHERING'])

/** Pure: may a guardian with these rows get this notification for this child? (tests/guardian-access.test.ts) */
export function mayNotify(key: string, mine: Areas, others: Areas[]): boolean {
  if (MONEY_EVENTS.has(key)) {
    if (!mine.money) return false
    if (others.some((o) => o.payer && o.money) && !mine.payer) return false // a payer is named: only the payer
    return true
  }
  if (LEARNING_EVENTS.has(key)) return mine.learning
  if (MEDIA_EVENTS.has(key)) return mine.media
  if (REQUEST_EVENTS.has(key)) return mine.requests
  if (PICKUP_EVENTS.has(key)) return !mine.noPickup
  return true
}

const pick = (r: { money: boolean; learning: boolean; media: boolean; requests: boolean; payer: boolean } | null | undefined): Areas =>
  r ? { money: r.money, learning: r.learning, media: r.media, requests: r.requests, payer: r.payer } : ALL_ON

async function guardianIdOfUser(userId: string) {
  return (await prisma.guardian.findUnique({ where: { userId }, select: { id: true } }))?.id ?? null
}

/** The areas a signed-in parent has for one child (all on when no row, or for a «Parent» row that is not a guardian). */
export async function areasFor(userId: string, studentId: string): Promise<Areas> {
  const gid = await guardianIdOfUser(userId)
  if (!gid) return ALL_ON
  return pick(await prisma.guardianAccess.findUnique({ where: { guardianId_studentId: { guardianId: gid, studentId } } }).catch(() => null))
}

export async function parentMay(userId: string, studentId: string, area: Area): Promise<boolean> {
  return (await areasFor(userId, studentId))[FIELD[area]] as boolean
}

/** Children of this parent whose area is switched off (to filter lists like invoices). */
export async function childrenWithout(userId: string, area: Area): Promise<string[]> {
  const gid = await guardianIdOfUser(userId)
  if (!gid) return []
  const rows = await prisma.guardianAccess.findMany({ where: { guardianId: gid, [FIELD[area]]: false }, select: { studentId: true } }).catch(() => [])
  return rows.map((r) => r.studentId)
}

/** All rows of a child (for notifications and the staff screen). */
export async function accessRowsOf(studentId: string) {
  return prisma.guardianAccess.findMany({ where: { studentId } }).catch(() => [])
}
export const areasOfRow = pick

/**
 * The branch sets one parent's areas for one child (reason required: an agreement / a court order). Only one payer per
 * child. Kept in AuditLog; every parent of the child is told «follow-up settings changed» (no details).
 */
export async function setAccess(staff: { id: string }, input: { studentId: string; guardianId: string; money: boolean; learning: boolean; media: boolean; requests: boolean; payer: boolean; reason: string }) {
  const linked = await prisma.guardian.findFirst({ where: { id: input.guardianId, students: { some: { id: input.studentId } } }, select: { id: true } })
  if (!linked) return { ok: false, status: 404, message: 'This parent is not linked to the student · ولي الأمر ده مش مربوط بالطالب' }
  const before = await prisma.guardianAccess.findUnique({ where: { guardianId_studentId: { guardianId: input.guardianId, studentId: input.studentId } } })
  const data = { money: input.money, learning: input.learning, media: input.media, requests: input.requests, payer: input.payer && input.money, reason: input.reason.trim().slice(0, 300), setById: staff.id }
  if (data.payer) await prisma.guardianAccess.updateMany({ where: { studentId: input.studentId, guardianId: { not: input.guardianId } }, data: { payer: false } })
  await prisma.guardianAccess.upsert({ where: { guardianId_studentId: { guardianId: input.guardianId, studentId: input.studentId } }, create: { guardianId: input.guardianId, studentId: input.studentId, ...data }, update: data })
  await prisma.auditLog.create({ data: { userId: staff.id, action: 'UPDATE', entityType: 'GuardianAccess', entityId: `${input.guardianId}:${input.studentId}`, changes: { before: before ? areasOfRow(before) : ALL_ON, after: data } as never } }).catch(() => null)
  const parents = await prisma.guardian.findMany({ where: { students: { some: { id: input.studentId } } }, select: { userId: true } })
  const st = await prisma.student.findUnique({ where: { id: input.studentId }, select: { firstName: true } })
  const { notifyUsers } = await import('@/lib/notifications/events')
  await notifyUsers(parents.map((p) => p.userId), 'FAMILY_PARENT_LINKED', {
    title: `Follow-up settings changed for ${st?.firstName ?? ''}`, titleAr: `إعدادات المتابعة اتغيرت لـ ${st?.firstName ?? ''}`,
    message: 'The branch changed what each parent follows. Questions? Call the branch.', messageAr: 'الفرع غيّر اللي كل ولي أمر بيتابعه. عندك سؤال؟ كلّم الفرع.',
  }).catch(() => null)
  return { ok: true }
}
