/**
 * 9/12 the phone ID card (S623–S634): what the family's phone shows besides the printed card — the level, today's
 * session, «came in at», the stamps count, a photo waiting for the branch; «the card is lost» from the phone (S632);
 * the family's photo for the card (S631: kept in OUR database, the branch approves it first). Server-only.
 */

import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'

export interface PhoneExtras {
  level: string | null
  /** today's next / current session (Cairo HH:MM) */
  today: { time: string; group: string } | null
  /** attendance recorded today (PRESENT / LATE) → Cairo HH:MM it was saved */
  checkedIn: string | null
  stamps: number
  photoPending: boolean
}

const cairoTime = (d: Date) => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false, timeZone: 'Africa/Cairo' }).format(d)

export async function phoneExtras(studentId: string): Promise<PhoneExtras> {
  const today = cairoToday()
  const [enr, stamps, pending, upcoming, att] = await Promise.all([
    prisma.studentEnrollment.findFirst({ where: { studentId, status: 'ACTIVE' }, orderBy: { createdAt: 'desc' }, select: { classSection: { select: { level: { select: { name: true } } } } } }),
    prisma.studentStamp.count({ where: { studentId } }),
    prisma.studentPhotoRequest.count({ where: { studentId, status: 'PENDING' } }),
    import('@/lib/schedule/student-upcoming').then((m) => m.studentUpcomingSessions(studentId, { days: 1, limit: 3 })).catch(() => null),
    prisma.enrollmentAttendanceRecord.findFirst({
      where: { attendanceDate: new Date(`${today}T00:00:00Z`), status: { in: ['PRESENT', 'LATE'] }, studentEnrollment: { studentId } },
      orderBy: { createdAt: 'asc' }, select: { createdAt: true },
    }),
  ])
  const t = upcoming?.sessions.find((s) => s.date === today && s.status !== 'CANCELLED') ?? null
  return {
    level: enr?.classSection.level?.name ?? null,
    today: t ? { time: t.time, group: t.group } : null,
    checkedIn: att ? cairoTime(att.createdAt) : null,
    stamps,
    photoPending: pending > 0,
  }
}

// ── S632 lost card ──────────────────────────────────────────────────────────────────────────────────────────────

/** The family says the card is lost: a new code at once (the old card stops working everywhere), no fee (the branch
 *  may charge it when it prints the new one), and the branch is told to print a new card. */
export async function reportLost(byUserId: string, studentId: string) {
  // once per child per 30 days from the phone (owner rule: never free card after card); the desk can still replace it
  const recent = await prisma.idCardEvent.count({ where: { kind: 'STUDENT', subjectId: studentId, action: 'REPLACED', reason: { startsWith: 'FAMILY' }, createdAt: { gte: new Date(Date.now() - 30 * 86_400_000) } } })
  if (recent) throw new PhotoError('Reported lost already this month — please call the branch · اتبلّغ إنه ضاع الشهر ده — كلّم الفرع لو سمحت', 'ASK_BRANCH')
  const { replaceCard } = await import('./engine')
  const r = await replaceCard({ id: byUserId, role: 'SUPER_ADMIN' }, 'STUDENT', studentId, { reason: 'FAMILY: lost', chargeFee: false })
  try {
    const s = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, campusId: true } })
    const { branchStaffUserIds, notifyUsers } = await import('@/lib/notifications/events')
    const name = `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim()
    await notifyUsers(await branchStaffUserIds(s?.campusId), 'ID_CARD', {
      title: `Lost ID card: ${name}`, message: 'The family reported the card lost. The old QR stopped; print a new card (ID cards → to print).',
      titleAr: `كارنيه ضاع: ${name}`, messageAr: 'العيلة بلّغت إن الكارنيه ضاع. الـQR القديم وقف؛ اطبع كارنيه جديد (الكارنيهات ← للطباعة).',
      relatedId: studentId,
    })
  } catch { /* never break the report */ }
  return { ok: true, code: r.code }
}

/** Students whose card was replaced and the new card was not printed yet (the branch's «to print» list). */
export async function cardsToPrint(studentIds: string[] | null): Promise<{ studentId: string; code: string; at: Date; byFamily: boolean }[]> {
  const rows = await prisma.idCardEvent.findMany({
    where: { kind: 'STUDENT', action: { in: ['REPLACED', 'PRINTED'] }, ...(studentIds ? { subjectId: { in: studentIds } } : {}), createdAt: { gte: new Date(Date.now() - 120 * 86_400_000) } },
    orderBy: { createdAt: 'asc' }, select: { subjectId: true, code: true, action: true, reason: true, createdAt: true },
  })
  const last = new Map<string, (typeof rows)[number]>()
  const printed = new Set<string>()
  for (const r of rows) {
    if (r.action === 'REPLACED') last.set(r.subjectId, r)
    else printed.add(`${r.subjectId}:${r.code}`)
  }
  return [...last.values()].filter((r) => !printed.has(`${r.subjectId}:${r.code}`)).map((r) => ({ studentId: r.subjectId, code: r.code, at: r.createdAt, byFamily: (r.reason ?? '').startsWith('FAMILY') }))
}

// ── S631 the family's photo ─────────────────────────────────────────────────────────────────────────────────────

export const PHOTO_MAX = 400 * 1024

/** JPEG / PNG / WebP by the first bytes (never by the name the browser sent). */
export function photoMime(b: Uint8Array): string | null {
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b.length > 12 && String.fromCharCode(...b.slice(0, 4)) === 'RIFF' && String.fromCharCode(...b.slice(8, 12)) === 'WEBP') return 'image/webp'
  return null
}

export class PhotoError extends Error { constructor(m: string, public code: string) { super(m) } }

export async function sendPhoto(byUserId: string, studentId: string, bytes: Uint8Array) {
  if (bytes.length > PHOTO_MAX) throw new PhotoError('The photo is too big (400 KB at most) · الصورة كبيرة (400 KB بالكتير)', 'TOO_BIG')
  const mime = photoMime(bytes)
  if (!mime) throw new PhotoError('Send a JPG, PNG or WebP photo · ابعت صورة JPG أو PNG أو WebP', 'BAD_TYPE')
  await prisma.studentPhotoRequest.deleteMany({ where: { studentId, status: 'PENDING' } })
  const row = await prisma.studentPhotoRequest.create({ data: { studentId, byUserId, data: Buffer.from(bytes), mime }, select: { id: true } })
  try {
    const s = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, campusId: true } })
    const { branchStaffUserIds, notifyUsers } = await import('@/lib/notifications/events')
    const name = `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim()
    await notifyUsers(await branchStaffUserIds(s?.campusId), 'ID_CARD', {
      title: `Card photo to check: ${name}`, message: 'The family sent a photo for the ID card. Approve it before printing (ID cards → photos).',
      titleAr: `صورة كارنيه تتراجع: ${name}`, messageAr: 'العيلة بعتت صورة للكارنيه. وافق عليها قبل الطباعة (الكارنيهات ← الصور).',
      relatedId: studentId,
    })
  } catch { /* never break the upload */ }
  return { id: row.id }
}

export async function pendingPhotos(studentIds: string[] | null) {
  const rows = await prisma.studentPhotoRequest.findMany({
    where: { status: 'PENDING', ...(studentIds ? { studentId: { in: studentIds } } : {}) },
    orderBy: { createdAt: 'asc' }, take: 200, select: { id: true, studentId: true, createdAt: true },
  })
  const st = await prisma.student.findMany({ where: { id: { in: rows.map((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true, registrationNumber: true, profilePicture: true } })
  const by = new Map(st.map((s) => [s.id, s]))
  return rows.map((r) => ({ ...r, student: by.get(r.studentId) ?? null }))
}

export async function decidePhoto(reviewerId: string, id: string, approve: boolean, allowed: (studentId: string) => Promise<boolean>) {
  const r = await prisma.studentPhotoRequest.findUnique({ where: { id }, select: { id: true, studentId: true, status: true } })
  if (!r || !(await allowed(r.studentId))) throw new PhotoError('Photo not found · الصورة مش موجودة', 'NOT_FOUND')
  if (r.status !== 'PENDING') throw new PhotoError('Already decided · اتقرر قبل كده', 'DECIDED')
  await prisma.studentPhotoRequest.update({ where: { id }, data: { status: approve ? 'APPROVED' : 'REJECTED', reviewedById: reviewerId, reviewedAt: new Date() } })
  if (approve) await prisma.student.update({ where: { id: r.studentId }, data: { profilePicture: `/api/cards/photo/${id}` } })
  try {
    const row = await prisma.studentPhotoRequest.findUnique({ where: { id }, select: { byUserId: true } })
    const { notifyUsers } = await import('@/lib/notifications/events')
    await notifyUsers([row?.byUserId], 'ID_CARD_FAMILY', approve
      ? { title: 'Card photo approved', message: 'The branch approved the photo; it is on the ID card now.', titleAr: 'صورة الكارنيه اتقبلت', messageAr: 'الفرع وافق على الصورة وبقت على الكارنيه.', relatedId: r.studentId }
      : { title: 'Card photo not accepted', message: 'Please send another one: a clear face, alone, no sunglasses.', titleAr: 'صورة الكارنيه ماتقبلتش', messageAr: 'ابعت صورة تانية: وش واضح، لوحده، من غير نضارة شمس.', relatedId: r.studentId })
  } catch { /* never break the decision */ }
  return { ok: true }
}
