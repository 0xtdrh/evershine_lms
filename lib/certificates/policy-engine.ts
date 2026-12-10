/**
 * 9-ب batch 2 (10/12) — the rules applied: which policy a certificate follows (lib/certificates/policy.ts), whether the
 * student still owes money for the group, approvals, releasing hidden certificates after payment, «who gets what» per
 * group, and bulk actions (S699). RBAC `certificates` (approve = approve waiting certificates).
 */

import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { notifyFamilies } from '@/lib/notifications/events'
import { canSeeStudent, loadPlaces, studentWhere, type Who } from '@/lib/places/server'
import { logCertEvent, issueCertificate, CertificateError } from './engine'
import { eventKey, scopeKeyOf } from './rules'
import { resolvePolicy, cleanRules, afterRelease, type CertRule, type CertPolicy, type PlaceOf } from './policy'

export const RULES_KEY = 'certificates.rules'

export async function getRules(): Promise<CertRule[]> {
  return cleanRules(await getSetting<unknown>(RULES_KEY, []))
}
export async function saveRules(raw: unknown, userId: string): Promise<CertRule[]> {
  const rules = cleanRules(raw)
  await setSetting(RULES_KEY, rules, userId)
  return rules
}

/** Branch / track / course / level of a certificate-to-be (the group's branch wins over the student's). */
export async function placeOf(studentId: string, o: { groupId?: string | null; levelId?: string | null; subjectId?: string | null }): Promise<PlaceOf> {
  const [st, group] = await Promise.all([
    prisma.student.findUnique({ where: { id: studentId }, select: { campusId: true } }),
    o.groupId ? prisma.classSection.findUnique({ where: { id: o.groupId }, select: { campusId: true, levelId: true } }) : null,
  ])
  const levelId = o.levelId ?? group?.levelId ?? null
  const level = levelId ? await prisma.level.findUnique({ where: { id: levelId }, select: { subjectId: true, subject: { select: { trackId: true } } } }) : null
  const courseId = o.subjectId ?? level?.subjectId ?? null
  const course = !level && courseId ? await prisma.academicSubject.findUnique({ where: { id: courseId }, select: { trackId: true } }) : null
  return { campusId: group?.campusId ?? st?.campusId ?? null, levelId, courseId, trackId: level?.subject?.trackId ?? course?.trackId ?? null }
}

export async function policyFor(studentId: string, o: { groupId?: string | null; levelId?: string | null; subjectId?: string | null }): Promise<CertPolicy> {
  return resolvePolicy(await getRules(), await placeOf(studentId, o))
}

/** The student still owes money on an invoice of this group (any unpaid invoice of the student when no group). */
export async function owesFor(studentId: string, groupId?: string | null): Promise<boolean> {
  const n = await prisma.feeInvoice.count({
    where: { studentId, ...(groupId ? { classSectionId: groupId } : {}), status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] } },
  })
  return n > 0
}

// ── approvals + release ──────────────────────────────────────────────────────────────────────────────────────

async function tellFamily(studentId: string, certificateId: string) {
  await notifyFamilies([studentId], 'CERTIFICATE_ISSUED', (s) => ({
    title: 'Certificate ready', message: `${s.firstName}'s certificate is ready in the portal.`,
    titleAr: 'الشهادة جاهزة', messageAr: `شهادة ${s.firstName} جاهزة على البوابة.`, relatedId: certificateId,
  }), { includeStudent: true }).catch(() => undefined)
}

/** Moves a certificate on after approval or payment: next hold (invoice) or free; reveals at once when the rule says so. */
async function release(certId: string, byUserId: string | null, kind: 'APPROVE' | 'PAID') {
  const c = await prisma.certificate.findUnique({ where: { id: certId }, select: { id: true, studentId: true, subjectId: true, holdReason: true, holdGroupId: true, isRevealed: true, status: true } })
  if (!c || c.status !== 'VALID' || !c.holdReason) return false
  const p = await policyFor(c.studentId, { groupId: c.holdGroupId, subjectId: c.subjectId })
  const unpaid = p.invoice === 'IGNORE' ? false : await owesFor(c.studentId, c.holdGroupId)
  if (kind === 'PAID' && unpaid) return false
  const next = afterRelease(p, { unpaid })
  const res = await prisma.certificate.updateMany({
    where: { id: certId, holdReason: c.holdReason },
    data: { holdReason: next.hold, ...(next.reveal && !c.isRevealed ? { isRevealed: true, revealedAt: new Date(), revealedBy: byUserId ?? 'system' } : {}) },
  })
  if (!res.count) return false
  await logCertEvent(certId, kind === 'APPROVE' ? 'APPROVE' : 'RELEASE', byUserId, next.hold ? `→ ${next.hold}` : null)
  if (next.reveal && !c.isRevealed) { await logCertEvent(certId, 'REVEAL', byUserId, 'rule: at once'); await tellFamily(c.studentId, certId) }
  return true
}

export async function approveCertificates(user: Who, ids: string[]): Promise<number> {
  let n = 0
  for (const id of ids.slice(0, 500)) {
    const c = await prisma.certificate.findUnique({ where: { id }, select: { studentId: true, holdReason: true } })
    if (!c || c.holdReason !== 'APPROVAL' || !(await canSeeStudent(user, c.studentId))) continue
    if (await release(id, user.id, 'APPROVE')) n++
  }
  return n
}

/** Hidden for an invoice → free once the group's invoices are paid. Runs from the daily job and the certificates list. */
export async function releasePaid(limit = 300): Promise<number> {
  const held = await prisma.certificate.findMany({ where: { holdReason: 'INVOICE', status: 'VALID' }, select: { id: true }, take: limit })
  let n = 0
  for (const c of held) if (await release(c.id, null, 'PAID')) n++
  return n
}

export async function waitingApprovalCount(user: Who): Promise<number> {
  const places = await loadPlaces(user)
  return prisma.certificate.count({ where: { holdReason: 'APPROVAL', status: 'VALID', ...(places.all ? {} : { student: studentWhere(places) as never }) } })
}

// ── «who gets what» for one group (S677) + issue for everyone who passed (S699) ──────────────────────────────

export type CandidateState = 'HAS' | 'WAITING_APPROVAL' | 'HIDDEN_UNPAID' | 'READY' | 'UNPAID_HOLD' | 'NOT_PASSED' | 'NO_RESULT' | 'REVOKED'

export async function groupCandidates(user: Who, groupId: string) {
  const g = await prisma.classSection.findUnique({
    where: { id: groupId },
    select: { id: true, className: true, sectionName: true, campusId: true, levelId: true, level: { select: { name: true, subjectId: true, subject: { select: { name: true } } } } },
  })
  if (!g) throw new CertificateError('NOT_FOUND', 'Group not found', 'الجروب مش موجود', 404)
  const enrollments = await prisma.studentEnrollment.findMany({
    where: { classSectionId: groupId, status: { in: ['ACTIVE', 'GRADUATED'] } },
    select: {
      id: true, studentId: true,
      student: { select: { id: true, firstName: true, lastName: true, fullNameAr: true } },
      levelResults: { select: { id: true, passed: true, finalScore: true, instructorFeedback: true, certificate: { select: { id: true, certificateNumber: true, status: true, holdReason: true, isRevealed: true } } } },
    },
  })
  const rows = []
  const policy = g.level ? await policyFor(enrollments[0]?.studentId ?? '', { groupId, levelId: g.levelId }) : null
  for (const e of enrollments) {
    if (!(await canSeeStudent(user, e.studentId))) continue
    const r = e.levelResults[0] ?? null
    const c = r?.certificate ?? null
    const unpaid = await owesFor(e.studentId, groupId)
    let state: CandidateState
    if (c) state = c.status === 'REVOKED' ? 'REVOKED' : c.holdReason === 'APPROVAL' ? 'WAITING_APPROVAL' : c.holdReason === 'INVOICE' ? 'HIDDEN_UNPAID' : 'HAS'
    else if (!r || r.passed == null) state = 'NO_RESULT'
    else if (!r.passed) state = 'NOT_PASSED'
    else if (!r.instructorFeedback) state = 'NO_RESULT'
    else state = unpaid && policy?.invoice === 'HOLD' ? 'UNPAID_HOLD' : 'READY'
    rows.push({
      studentId: e.studentId, name: e.student.fullNameAr || `${e.student.firstName} ${e.student.lastName}`,
      resultId: r?.id ?? null, finalScore: r?.finalScore ?? null, unpaid, state,
      certificate: c ? { id: c.id, number: c.certificateNumber, isRevealed: c.isRevealed } : null,
    })
  }
  return { group: { id: g.id, name: `${g.className}${g.sectionName ? ` ${g.sectionName}` : ''}`, level: g.level?.name ?? null, course: g.level?.subject?.name ?? null }, policy, rows }
}

/** Issues the certificate of every READY student of the group (a person pressed it: «MANUAL» scopes too). */
export async function issueForGroup(user: Who, groupId: string, studentIds?: string[]): Promise<{ issued: number; skipped: number }> {
  const data = await groupCandidates(user, groupId)
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { levelId: true, level: { select: { subjectId: true, subject: { select: { name: true } } } } } })
  let issued = 0, skipped = 0
  for (const r of data.rows) {
    if (studentIds && !studentIds.includes(r.studentId)) continue
    if (r.state !== 'READY' || !r.resultId) { skipped++; continue }
    const made = await issueCertificate({
      studentId: r.studentId, type: 'COMPLETION', title: `${g?.level?.subject?.name ?? 'Course'} — Level Completion`, issuedBy: user.id,
      subjectId: g?.level?.subjectId ?? null, levelId: g?.levelId ?? null, levelResultId: r.resultId, scopeKey: scopeKeyOf('RESULT', r.resultId),
      groupId, auto: false, useRules: true,
    })
    if (made.created) issued++; else skipped++
  }
  return { issued, skipped }
}

/** Bulk reveal / hide of chosen certificates (released ones only; places-checked). */
export async function bulkReveal(user: Who, ids: string[], reveal: boolean): Promise<number> {
  let n = 0
  for (const id of ids.slice(0, 500)) {
    const c = await prisma.certificate.findUnique({ where: { id }, select: { studentId: true, status: true, holdReason: true, isRevealed: true } })
    if (!c || c.status !== 'VALID' || c.holdReason || c.isRevealed === reveal || !(await canSeeStudent(user, c.studentId))) continue
    await prisma.certificate.update({ where: { id }, data: reveal ? { isRevealed: true, revealedAt: new Date(), revealedBy: user.id } : { isRevealed: false, revealedAt: null, revealedBy: null } })
    await logCertEvent(id, reveal ? 'REVEAL' : 'HIDE', user.id)
    if (reveal) await tellFamily(c.studentId, id)
    n++
  }
  return n
}

/** The print page writes «printed» in each certificate's history (places-checked). */
export async function logPrints(user: Who, ids: string[]): Promise<number> {
  let n = 0
  for (const id of ids.slice(0, 300)) {
    const c = await prisma.certificate.findUnique({ where: { id }, select: { studentId: true, status: true, holdReason: true } })
    if (!c || c.status !== 'VALID' || c.holdReason || !(await canSeeStudent(user, c.studentId))) continue
    await logCertEvent(id, 'PRINT', user.id)
    n++
  }
  return n
}

/**
 * 9-ب batch 5 (10/12): certificates for a workshop / competition / event — one per student per event (scope EVENT:<key>),
 * revealed at once (a person pressed «issue»), places-checked. Returns how many were made / already had one / not allowed.
 */
export async function issueForEvent(user: Who, input: { name: string; date: string; type: 'ACHIEVEMENT' | 'COMPLETION' | 'PERFORMANCE'; studentIds: string[]; ceremonyDate?: string | null }) {
  const name = input.name.trim().slice(0, 120)
  if (name.length < 3) throw new CertificateError('BAD', 'Write the event name', 'اكتب اسم الفعالية', 400)
  // owner 11/12: «تظهر على طول أو تستنى الحفلة» — a ceremony date keeps them hidden until that day (daily job) or a manual reveal
  const ceremony = input.ceremonyDate && /^\d{4}-\d{2}-\d{2}$/.test(input.ceremonyDate) ? input.ceremonyDate : null
  if (ceremony && ceremony < cairoToday()) throw new CertificateError('BAD', 'The ceremony date has passed', 'ميعاد الحفلة عدّى', 400)
  const key = eventKey(name, input.date)
  let issued = 0, had = 0, refused = 0
  for (const studentId of [...new Set(input.studentIds)].slice(0, 300)) {
    if (!(await canSeeStudent(user, studentId))) { refused++; continue }
    const made = await issueCertificate({
      studentId, type: input.type, title: name, issuedBy: user.id, scopeKey: scopeKeyOf('EVENT', key),
      remarks: `EVENT:${key}`, isRevealed: !ceremony, auto: false,
    })
    if (made.created) { issued++; if (!ceremony) await tellFamily(studentId, made.id) } else had++
  }
  if (ceremony) await saveCeremony(scopeKeyOf('EVENT', key), ceremony, name, user.id)
  return { issued, had, refused, key, ceremony }
}

// ── ceremonies of events (owner 11/12): hidden until the day, then shown by the daily job ──────────────────────────
const CEREMONIES = 'certificates.ceremonies'
type Ceremony = { scopeKey: string; date: string; name: string }

async function saveCeremony(scopeKey: string, date: string, name: string, userId: string) {
  const list = (await getSetting<Ceremony[]>(CEREMONIES, [])).filter((c) => c.scopeKey !== scopeKey)
  await setSetting(CEREMONIES, [...list, { scopeKey, date, name }].slice(-200), userId)
}

/** Ceremonies still ahead (for the events screen). */
export async function upcomingCeremonies(): Promise<Ceremony[]> {
  const today = cairoToday()
  return (await getSetting<Ceremony[]>(CEREMONIES, [])).filter((c) => c.date >= today).sort((a, b) => a.date.localeCompare(b.date))
}

/** Daily job: an event whose ceremony day came → its hidden certificates are shown + the families told. */
export async function revealDueCeremonies(): Promise<number> {
  const today = cairoToday()
  const list = await getSetting<Ceremony[]>(CEREMONIES, [])
  const due = list.filter((c) => c.date <= today)
  if (!due.length) return 0
  let n = 0
  for (const c of due) {
    const certs = await prisma.certificate.findMany({ where: { scopeKey: c.scopeKey, status: 'VALID', holdReason: null, isRevealed: false }, select: { id: true, studentId: true } })
    for (const x of certs) {
      await prisma.certificate.update({ where: { id: x.id }, data: { isRevealed: true, revealedAt: new Date(), revealedBy: null } })
      await logCertEvent(x.id, 'REVEAL', null, 'ceremony day')
      await tellFamily(x.studentId, x.id)
      n++
    }
  }
  await setSetting(CEREMONIES, list.filter((c) => c.date > today))
  return n
}
