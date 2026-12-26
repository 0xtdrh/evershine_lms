/**
 * 9-ب batch 1 (10/12) — ONE engine for every certificate (S675): level results, recorded courses, track graduation,
 * star of the month, manual documents. Each certificate:
 *  - number from `takeNumber` (DocumentCounter lock, CAIRO year) → two at the same moment never clash (problem 8),
 *  - secret code inside the QR link (problems 1-3),
 *  - frozen copy of names / course / level / branch at issue time (S676),
 *  - ONE per student + scope (S680: `scopeKey` + a named lock),
 *  - every step written in CertificateEvent (issue / reveal / print / copy / revoke / re-issue).
 * Pure rules: lib/certificates/rules.ts.
 */

import { randomBytes } from 'node:crypto'
import QRCode from 'qrcode'
import type { CertificateType, Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { takeNumber } from '@/lib/ids/counter'
import { withNamedLock } from '@/lib/db/named-lock'
import { cairoToday } from '@/lib/dates/cairo'
import {
  certPrefixFor, makeVerifyCode, verifyUrl, normalizeNumber, publicView, scopeFromOld, canRevoke, canReissue,
  reissueNumber, baseNumber, fullNameOf, staffPublicView, type CertSnapshot, type CertEventKind, type PublicView,
} from './rules'

export const siteBase = () => process.env.NEXT_PUBLIC_APP_URL || 'https://evershine-lms-technova.vercel.app'
const newCode = () => makeVerifyCode((n) => randomBytes(n))
const qrFor = (number: string, code: string) =>
  QRCode.toDataURL(verifyUrl(siteBase(), number, code), { errorCorrectionLevel: 'H', type: 'image/png', width: 300, margin: 2 })

export class CertificateError extends Error {
  constructor(public code: string, public en: string, public ar: string, public status = 400) { super(en) }
}

export async function logCertEvent(certificateId: string, kind: CertEventKind, byUserId: string | null, note?: string | null) {
  try {
    await prisma.certificateEvent.create({ data: { certificateId, kind, byUserId: byUserId?.slice(0, 40) ?? null, note: note ? note.slice(0, 300) : null } })
  } catch (err) {
    console.error('[CERT_EVENT]', err) // never breaks the action
  }
}

async function snapshotOf(studentId: string, subjectId: string | null, levelId: string | null): Promise<CertSnapshot> {
  const [st, subject, level] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, fullNameEn: true, fullNameAr: true, campus: { select: { name: true } } } }),
    subjectId ? prisma.academicSubject.findUnique({ where: { id: subjectId }, select: { name: true, track: { select: { name: true } } } }) : null,
    levelId ? prisma.level.findUnique({ where: { id: levelId }, select: { name: true, subject: { select: { name: true, track: { select: { name: true } } } } } }) : null,
  ])
  if (!st) throw new CertificateError('NO_STUDENT', 'Student not found', 'الطالب مش موجود', 404)
  return {
    v: 1,
    fullNameEn: fullNameOf(st),
    fullNameAr: st.fullNameAr?.trim() || null,
    courseName: subject?.name ?? level?.subject?.name ?? null,
    levelName: level?.name ?? null,
    trackName: subject?.track?.name ?? level?.subject?.track?.name ?? null,
    campusName: st.campus?.name ?? null,
    issuedOn: cairoToday(),
  }
}

export interface IssueInput {
  studentId: string
  type: CertificateType
  title: string
  issuedBy: string
  subjectId?: string | null
  levelId?: string | null
  levelResultId?: string | null
  /** one per student + scope; null = no limit (manual documents) */
  scopeKey?: string | null
  remarks?: string | null
  pdfUrl?: string | null
  isRevealed?: boolean
  templateId?: string | null
  /** 9-ب batch 2: follow the issue / reveal / invoice rules of the scope (level results, «issue for the group») */
  useRules?: boolean
  /** true = the system issues it on its own; false = a person pressed «issue» (MANUAL scopes allowed) */
  auto?: boolean
  /** the group whose invoices count (rules) */
  groupId?: string | null
}

export type IssueResult = { id: string; certificateNumber: string; created: boolean; skipped?: 'MANUAL' | 'UNPAID'; hold?: string | null; revealed?: boolean }

/** Issues a certificate once per scope. Returns the existing one when the scope already has a valid certificate. */
export async function issueCertificate(input: IssueInput): Promise<IssueResult> {
  const run = () => issueOnce(input)
  const r = !input.scopeKey ? await run() : await withNamedLock(`tn-cert:${input.studentId}:${input.scopeKey}`.slice(0, 64), run, () => {
    throw new CertificateError('BUSY', 'Being issued right now', 'بتطلع دلوقتي', 409)
  }, 30)
  // S2054: a new certificate the family can see moves the «N certificates» / «recorded courses» stamps at once (outside the
  // lock). The track graduation certificate comes FROM the passport check, so it is left out; the daily sweep catches the rest.
  if (r.created && r.revealed && !input.remarks?.startsWith('TRACK_GRADUATION:')) {
    await import('@/lib/passport/engine').then((m) => m.evaluateStamps(input.studentId)).catch((e) => console.error('[CERT_STAMPS]', e))
  }
  return r
}

async function existingFor(input: IssueInput) {
  if (input.levelResultId) {
    const r = await prisma.certificate.findUnique({ where: { levelResultId: input.levelResultId }, select: { id: true, certificateNumber: true } })
    if (r) return r
  }
  if (!input.scopeKey) return null
  return prisma.certificate.findFirst({
    where: { studentId: input.studentId, scopeKey: input.scopeKey, status: 'VALID' },
    select: { id: true, certificateNumber: true },
  })
}

async function issueOnce(input: IssueInput): Promise<IssueResult> {
  const found = await existingFor(input)
  if (found) return { ...found, created: false }
  // 9-ب batch 2: the scope's rules decide if it comes out now, waits for approval, or hides until paid
  let hold: string | null = null
  let revealNow = !!input.isRevealed
  if (input.useRules) {
    const { policyFor, owesFor } = await import('./policy-engine')
    const { decideIssue } = await import('./policy')
    const p = await policyFor(input.studentId, { groupId: input.groupId, levelId: input.levelId, subjectId: input.subjectId })
    const unpaid = p.invoice === 'IGNORE' ? false : await owesFor(input.studentId, input.groupId)
    const d = decideIssue(p, { auto: input.auto !== false, unpaid })
    if (d.issue === false) return { id: '', certificateNumber: '', created: false, skipped: d.why }
    hold = d.hold
    revealNow = d.reveal
  }
  const snapshot = await snapshotOf(input.studentId, input.subjectId ?? null, input.levelId ?? null)
  const templateId = input.templateId !== undefined ? input.templateId
    : (await prisma.certificateTemplate.findFirst({ where: { isDefault: true }, select: { id: true } }))?.id ?? null
  const code = newCode()
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const created = await prisma.$transaction(async (tx) => {
        const certificateNumber = await takeNumber(tx, { prefix: certPrefixFor(), pad: 5, table: 'Certificate', column: 'certificateNumber' }, { resync: attempt > 0 })
        const qrCodeUrl = await qrFor(certificateNumber, code)
        return tx.certificate.create({
          data: {
            studentId: input.studentId, type: input.type, title: input.title.slice(0, 190), issuedBy: input.issuedBy,
            certificateNumber, qrCodeUrl, verifyCode: code, snapshot: snapshot as unknown as Prisma.InputJsonValue,
            scopeKey: input.scopeKey ?? null, subjectId: input.subjectId ?? null, levelResultId: input.levelResultId ?? null,
            remarks: input.remarks ?? null, pdfUrl: input.pdfUrl ?? null, templateId,
            isRevealed: revealNow, ...(revealNow && { revealedAt: new Date(), revealedBy: input.issuedBy }),
            holdReason: hold, holdGroupId: hold ? input.groupId ?? null : null,
          },
          select: { id: true, certificateNumber: true },
        })
      })
      await logCertEvent(created.id, 'ISSUE', input.issuedBy === 'system' ? null : input.issuedBy, input.scopeKey ?? input.type)
      if (hold) await logCertEvent(created.id, 'HELD', null, hold)
      if (input.useRules && revealNow) {
        const { notifyFamilies } = await import('@/lib/notifications/events')
        await notifyFamilies([input.studentId], 'CERTIFICATE_ISSUED', (st) => ({
          title: 'Certificate ready', message: `${st.firstName}'s certificate is ready in the portal.`,
          titleAr: 'الشهادة جاهزة', messageAr: `شهادة ${st.firstName} جاهزة على البوابة.`, relatedId: created.id,
        }), { includeStudent: true }).catch(() => undefined)
      }
      return { ...created, created: true, hold, revealed: revealNow }
    } catch (e) {
      if ((e as { code?: string }).code !== 'P2002') throw e
      const again = await existingFor(input)
      if (again) return { ...again, created: false }
    }
  }
  throw new CertificateError('NUMBER_CLASH', 'Could not take a certificate number, try again', 'مقدرناش ناخد رقم شهادة، جرّب تاني', 409)
}

// ── old certificates: a secret code + scope + frozen copy (once, lazily) ─────────────────────────────────────

/** Gives every old certificate (no code yet) a code, a new QR, its scope and a frozen copy. Returns how many. */
export async function upgradeOldCertificates(limit = 200): Promise<number> {
  const old = await prisma.certificate.findMany({
    where: { verifyCode: null },
    select: { id: true, certificateNumber: true, studentId: true, subjectId: true, remarks: true, levelResultId: true, issuedDate: true },
    take: limit,
  })
  let n = 0
  for (const c of old) {
    const code = newCode()
    try {
      const snap = await snapshotOf(c.studentId, c.subjectId, null)
      snap.issuedOn = cairoToday(c.issuedDate)
      const res = await prisma.certificate.updateMany({
        where: { id: c.id, verifyCode: null },
        data: { verifyCode: code, qrCodeUrl: await qrFor(c.certificateNumber, code), scopeKey: scopeFromOld(c), snapshot: snap as unknown as Prisma.InputJsonValue },
      })
      if (res.count) { n++; await logCertEvent(c.id, 'CODE', null, 'old certificate') }
    } catch (err) {
      console.error('[CERT_UPGRADE]', c.id, err)
    }
  }
  return n
}

// ── public check ─────────────────────────────────────────────────────────────────────────────────────────────

export async function checkPublic(numberRaw: string, code: string | null | undefined): Promise<PublicView | null> {
  const number = normalizeNumber(numberRaw)
  if (!number) return null
  const c = await prisma.certificate.findUnique({
    where: { certificateNumber: number },
    select: {
      id: true, certificateNumber: true, title: true, type: true, issuedDate: true, status: true, isRevealed: true, verifyCode: true, snapshot: true, holdReason: true,
      student: { select: { firstName: true, lastName: true, fullNameEn: true } }, subject: { select: { name: true } },
    },
  })
  if (!c) {
    // owner 11/12: the same number sequence also holds instructor certificates
    const { staffCertForCheck } = await import('./staff-certs')
    const st = await staffCertForCheck(number)
    if (!st) return null
    const snap = (st.snapshot ?? {}) as { name?: string; scopeName?: string | null }
    return staffPublicView({ ...st, name: snap.name ?? '', scopeName: snap.scopeName ?? null }, code, cairoToday())
  }
  if (c.holdReason === 'APPROVAL') return null // not approved yet = not a certificate yet
  const replaced = c.status === 'REVOKED'
    ? await prisma.certificate.findFirst({ where: { reissueOf: c.id }, select: { certificateNumber: true } })
    : null
  const snap = (c.snapshot ?? null) as Partial<CertSnapshot> | null
  return publicView({
    certificateNumber: c.certificateNumber, title: c.title, type: c.type, issuedDate: c.issuedDate, status: c.status,
    isRevealed: c.isRevealed, verifyCode: c.verifyCode, replacedBy: replaced?.certificateNumber ?? null,
    fullName: snap?.fullNameEn || fullNameOf(c.student), courseName: snap?.courseName ?? c.subject?.name ?? null, levelName: snap?.levelName ?? null,
  }, code)
}

// ── staff actions ────────────────────────────────────────────────────────────────────────────────────────────

export async function revokeCertificate(id: string, byUserId: string, reason: string) {
  const c = await prisma.certificate.findUnique({ where: { id }, select: { id: true, status: true } })
  if (!c) throw new CertificateError('NOT_FOUND', 'Certificate not found', 'الشهادة مش موجودة', 404)
  const ok = canRevoke(c, reason)
  if (!ok.ok) throw new CertificateError('REFUSED', ok.en ?? 'Refused', ok.ar ?? 'مرفوض')
  const res = await prisma.certificate.updateMany({
    where: { id, status: 'VALID' },
    data: { status: 'REVOKED', revokedAt: new Date(), revokedBy: byUserId, revokedReason: reason.trim().slice(0, 300) },
  })
  if (!res.count) throw new CertificateError('REFUSED', 'Already revoked', 'الشهادة ملغية خلاص')
  await logCertEvent(id, 'REVOKE', byUserId, reason)
}

/** Name corrected / paper damaged: a NEW certificate «<number>-R<n>» replaces the old one (which becomes REVOKED). */
export async function reissueCertificate(id: string, byUserId: string, reason: string): Promise<IssueResult> {
  const c = await prisma.certificate.findUnique({ where: { id } })
  if (!c) throw new CertificateError('NOT_FOUND', 'Certificate not found', 'الشهادة مش موجودة', 404)
  const ok = canReissue(c, reason)
  if (!ok.ok) throw new CertificateError('REFUSED', ok.en ?? 'Refused', ok.ar ?? 'مرفوض')
  const n = c.reissueNo + 1
  const number = reissueNumber(baseNumber(c.certificateNumber), n)
  const code = newCode()
  const old = (c.snapshot ?? null) as unknown as CertSnapshot | null
  const snap = await snapshotOf(c.studentId, c.subjectId, null)
  // the name may have been corrected — the rest stays as issued the first time
  const snapshot: CertSnapshot = old ? { ...old, fullNameEn: snap.fullNameEn, fullNameAr: snap.fullNameAr, issuedOn: cairoToday() } : snap
  const created = await prisma.$transaction(async (tx) => {
    const done = await tx.certificate.updateMany({
      where: { id, status: 'VALID' },
      data: { status: 'REVOKED', revokedAt: new Date(), revokedBy: byUserId, revokedReason: `REISSUED: ${reason.trim()}`.slice(0, 300), levelResultId: null },
    })
    if (!done.count) throw new CertificateError('REFUSED', 'Already revoked', 'الشهادة ملغية خلاص')
    return tx.certificate.create({
      data: {
        studentId: c.studentId, type: c.type, title: c.title, issuedBy: byUserId, certificateNumber: number,
        qrCodeUrl: await qrFor(number, code), verifyCode: code, snapshot: snapshot as unknown as Prisma.InputJsonValue,
        scopeKey: c.scopeKey, subjectId: c.subjectId, levelResultId: c.levelResultId, remarks: c.remarks, pdfUrl: c.pdfUrl,
        templateId: c.templateId, isRevealed: c.isRevealed, revealedAt: c.revealedAt, revealedBy: c.revealedBy,
        reissueOf: c.id, reissueNo: n, holdReason: c.holdReason, holdGroupId: c.holdGroupId,
      },
      select: { id: true, certificateNumber: true },
    })
  })
  await logCertEvent(c.id, 'REVOKE', byUserId, `→ ${created.certificateNumber}: ${reason}`)
  await logCertEvent(created.id, 'REISSUE', byUserId, `← ${c.certificateNumber}: ${reason}`)
  return { ...created, created: true }
}

/** A lost paper: same certificate, printed again with «copy N». */
export async function markCopy(id: string, byUserId: string): Promise<number> {
  const c = await prisma.certificate.findUnique({ where: { id }, select: { status: true, holdReason: true } })
  if (!c) throw new CertificateError('NOT_FOUND', 'Certificate not found', 'الشهادة مش موجودة', 404)
  if (c.holdReason === 'APPROVAL') throw new CertificateError('REFUSED', 'Waiting for approval — approve it first', 'مستنية موافقة — وافق عليها الأول')
  if (c.status !== 'VALID') throw new CertificateError('REFUSED', 'A revoked certificate cannot be copied', 'الشهادة الملغية ماتتطبعش منها نسخة')
  const u = await prisma.certificate.update({ where: { id }, data: { copies: { increment: 1 } }, select: { copies: true } })
  await logCertEvent(id, 'COPY', byUserId, `#${u.copies}`)
  return u.copies
}
