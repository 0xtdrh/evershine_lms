/**
 * Owner 11/12: the family may PRINT a certificate from the portal when the rule says so (certificates rules, field «print»,
 * closed by default), at most `parentPrintMax` times per certificate (S715; more = ask the branch). Each print is written
 * in the certificate's history (FAMILY_PRINT). Only revealed, released (not held), valid certificates of their own children.
 */
import { prisma } from '@/lib/prisma'
import { policyFor } from './policy-engine'
import { getCertSettings } from './settings'
import { logCertEvent, CertificateError } from './engine'

export interface FamilyPrint { allowed: boolean; left: number; max: number }

/** The students a portal person may print for: a parent's children, or the student himself. Staff → null. */
export async function familyStudentIds(user: { id: string; role: string }): Promise<string[] | null> {
  if (user.role === 'STUDENT') {
    const s = await prisma.student.findUnique({ where: { userId: user.id }, select: { id: true } })
    return s ? [s.id] : []
  }
  if (user.role === 'PARENT' || user.role === 'GUARDIAN') {
    const g = await prisma.guardian.findUnique({ where: { userId: user.id }, select: { students: { select: { id: true } } } })
    return g?.students.map((s) => s.id) ?? []
  }
  return null
}

type CertLite = { id: string; studentId: string; subjectId: string | null; scopeKey: string | null; levelResult?: { studentEnrollment: { classSectionId: string } } | null }

/** Print state for each certificate (the rule for its place + how many prints are left). */
export async function familyPrintState(certs: CertLite[]): Promise<Map<string, FamilyPrint>> {
  const out = new Map<string, FamilyPrint>()
  if (!certs.length) return out
  const [settings, used] = await Promise.all([
    getCertSettings(),
    prisma.certificateEvent.groupBy({ by: ['certificateId'], where: { certificateId: { in: certs.map((c) => c.id) }, kind: 'FAMILY_PRINT' }, _count: { _all: true } }),
  ])
  const usedOf = new Map(used.map((u) => [u.certificateId, u._count._all]))
  for (const c of certs) {
    const levelId = c.scopeKey?.startsWith('RECORDED:') ? c.scopeKey.slice(9) : null
    const pol = await policyFor(c.studentId, { groupId: c.levelResult?.studentEnrollment.classSectionId ?? null, levelId, subjectId: c.subjectId })
    const max = settings.parentPrintMax
    out.set(c.id, { allowed: pol.print === 'ALLOW' && max > 0, left: Math.max(0, max - (usedOf.get(c.id) ?? 0)), max })
  }
  return out
}

const LITE = { id: true, studentId: true, subjectId: true, scopeKey: true, status: true, holdReason: true, isRevealed: true, levelResult: { select: { studentEnrollment: { select: { classSectionId: true } } } } } as const

/** Which of these ids the person may print now (own, open, allowed, prints left). */
export async function printableForFamily(user: { id: string; role: string }, ids: string[]): Promise<{ ok: string[]; studentIds: string[] }> {
  const mine = await familyStudentIds(user)
  if (!mine?.length) return { ok: [], studentIds: [] }
  const certs = await prisma.certificate.findMany({ where: { id: { in: ids.slice(0, 50) }, studentId: { in: mine } }, select: LITE })
  const open = certs.filter((c) => c.status === 'VALID' && !c.holdReason && c.isRevealed)
  const state = await familyPrintState(open)
  return { ok: open.filter((c) => state.get(c.id)?.allowed && (state.get(c.id)?.left ?? 0) > 0).map((c) => c.id), studentIds: mine }
}

/** The family pressed «print»: one print counted per certificate. Refused when closed or nothing left. */
export async function recordFamilyPrint(user: { id: string; role: string }, ids: string[]): Promise<number> {
  const { ok } = await printableForFamily(user, ids)
  if (!ok.length) throw new CertificateError('PRINT_CLOSED', 'Printing is not available for this certificate — ask the branch', 'الطباعة مش متاحة للشهادة دي — اطلبها من الفرع', 403)
  for (const id of ok) await logCertEvent(id, 'FAMILY_PRINT', user.id)
  return ok.length
}
