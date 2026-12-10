/**
 * 9-ب batch 1 (10/12) — the team's certificates screen (problem 6): search by number / name, filters, history.
 * Places: a person sees only certificates of students in their places. RBAC `certificates`.
 */

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { loadPlaces, studentWhere, canSeeStudent, type Who } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { upgradeOldCertificates } from './engine'
import { normalizeNumber, type CertSnapshot } from './rules'

let upgradedAt = 0
/** Old certificates get their secret code once (at most every 10 minutes, in the background of a list). */
async function upgradeOnce() {
  if (Date.now() - upgradedAt < 10 * 60_000) return
  upgradedAt = Date.now()
  try { await upgradeOldCertificates(500) } catch (err) { console.error('[CERT_UPGRADE]', err) }
  try { await (await import('./policy-engine')).releasePaid() } catch (err) { console.error('[CERT_RELEASE]', err) }
}

export interface ListFilters {
  q?: string | null
  type?: string | null
  status?: string | null // VALID | REVOKED
  revealed?: string | null // yes | no
  campusId?: string | null
  /** APPROVAL | INVOICE = only the held ones */
  held?: string | null
  page?: number
  /** export: up to 5000 rows in one go */
  all?: boolean
}

const PAGE = 50

export async function listCertificates(user: Who, f: ListFilters) {
  await upgradeOnce()
  const places = await loadPlaces(user)
  const and: Prisma.CertificateWhereInput[] = []
  if (!places.all) and.push({ student: studentWhere(places) as Prisma.StudentWhereInput })
  if (f.campusId) and.push({ student: { campusId: f.campusId } })
  if (f.type) and.push({ type: f.type as never })
  if (f.status === 'VALID' || f.status === 'REVOKED') and.push({ status: f.status })
  if (f.revealed === 'yes') and.push({ isRevealed: true })
  if (f.revealed === 'no') and.push({ isRevealed: false })
  if (f.held === 'APPROVAL' || f.held === 'INVOICE') and.push({ holdReason: f.held, status: 'VALID' })
  const q = String(f.q ?? '').trim().slice(0, 80)
  if (q) {
    const num = normalizeNumber(q)
    and.push({
      OR: [
        { certificateNumber: { contains: num } },
        { title: { contains: q } },
        { student: { OR: [{ firstName: { contains: q } }, { lastName: { contains: q } }, { fullNameAr: { contains: q } }, { fullNameEn: { contains: q } }, { registrationNumber: { contains: q } }] } },
      ],
    })
  }
  const where: Prisma.CertificateWhereInput = and.length ? { AND: and } : {}
  const page = Math.max(1, Math.min(200, f.page ?? 1))
  const [rows, total, counts] = await Promise.all([
    prisma.certificate.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: f.all ? 0 : (page - 1) * PAGE,
      take: f.all ? 5000 : PAGE,
      select: {
        id: true, certificateNumber: true, title: true, type: true, issuedDate: true, status: true, isRevealed: true,
        copies: true, reissueNo: true, scopeKey: true, snapshot: true, holdReason: true,
        student: { select: { id: true, firstName: true, lastName: true, fullNameAr: true, registrationNumber: true, campus: { select: { name: true } } } },
        subject: { select: { name: true } },
      },
    }),
    prisma.certificate.count({ where }),
    prisma.certificate.groupBy({ by: ['status', 'isRevealed', 'holdReason'], where: places.all ? {} : { student: studentWhere(places) as Prisma.StudentWhereInput }, _count: { _all: true } }),
  ])
  const numbers = { valid: 0, hidden: 0, revoked: 0, approval: 0, unpaid: 0 }
  for (const c of counts) {
    if (c.status === 'REVOKED') numbers.revoked += c._count._all
    else if (c.holdReason === 'APPROVAL') numbers.approval += c._count._all
    else if (c.holdReason === 'INVOICE') { numbers.valid += c._count._all; numbers.unpaid += c._count._all }
    else { numbers.valid += c._count._all; if (!c.isRevealed) numbers.hidden += c._count._all }
  }
  return {
    page, pageSize: PAGE, total, numbers,
    rows: rows.map((r) => {
      const snap = (r.snapshot ?? null) as Partial<CertSnapshot> | null
      return {
        id: r.id, certificateNumber: r.certificateNumber, title: r.title, type: r.type, issuedDate: r.issuedDate, status: r.status,
        isRevealed: r.isRevealed, copies: r.copies, reissueNo: r.reissueNo, holdReason: r.holdReason,
        studentId: r.student.id, studentName: snap?.fullNameAr || r.student.fullNameAr || `${r.student.firstName} ${r.student.lastName}`,
        registrationNumber: r.student.registrationNumber, campus: snap?.campusName ?? r.student.campus?.name ?? null,
        course: [snap?.courseName ?? r.subject?.name, snap?.levelName].filter(Boolean).join(' — ') || null,
      }
    }),
  }
}

export async function certificateDetail(user: Who, id: string) {
  const c = await prisma.certificate.findUnique({
    where: { id },
    include: {
      student: { select: { id: true, firstName: true, lastName: true, fullNameAr: true, fullNameEn: true, registrationNumber: true } },
      subject: { select: { name: true } },
    },
  })
  if (!c || !(await canSeeStudent(user, c.studentId))) return null
  const [events, replacedBy, replaces] = await Promise.all([
    prisma.certificateEvent.findMany({ where: { certificateId: id }, orderBy: { at: 'desc' }, take: 100 }),
    prisma.certificate.findFirst({ where: { reissueOf: id }, select: { id: true, certificateNumber: true } }),
    c.reissueOf ? prisma.certificate.findUnique({ where: { id: c.reissueOf }, select: { id: true, certificateNumber: true } }) : null,
  ])
  const userIds = [...new Set([...events.map((e) => e.byUserId), c.issuedBy, c.revokedBy, c.revealedBy].filter((x): x is string => !!x && x !== 'system'))]
  const names = userIds.length ? await staffNames(userIds) : new Map<string, string>()
  const nameOf = (uid: string | null | undefined) => (!uid ? null : uid === 'system' ? 'system' : names.get(uid) ?? null)
  return {
    id: c.id, certificateNumber: c.certificateNumber, title: c.title, type: c.type, issuedDate: c.issuedDate, status: c.status,
    isRevealed: c.isRevealed, revealedAt: c.revealedAt, revokedAt: c.revokedAt, revokedReason: c.revokedReason, revokedByName: nameOf(c.revokedBy),
    issuedByName: nameOf(c.issuedBy), holdReason: c.holdReason, copies: c.copies, reissueNo: c.reissueNo, scopeKey: c.scopeKey,
    snapshot: c.snapshot as unknown as CertSnapshot | null, student: c.student, subject: c.subject, qrCodeUrl: c.qrCodeUrl,
    replacedBy, replaces,
    events: events.map((e) => ({ id: e.id, kind: e.kind, at: e.at, note: e.note, by: nameOf(e.byUserId) })),
  }
}
