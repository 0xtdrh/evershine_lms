/**
 * Owner 11/12 (PLAN item 18 «آه، وممكن شهادات أكتر للمدربين»): INSTRUCTOR certificates.
 *   kinds: QUALIFICATION (a track / course / level — also puts him on the «qualified» list used for substitutes),
 *          TRAINING (a workshop / training he attended), EXCELLENCE (instructor of the month — automatic from the team
 *          rankings), SERVICE (each full year from the hire date — automatic), ONBOARDING (first-week tasks all done — automatic).
 *   Same number sequence + the same public check page, which says «مدرّب معتمد من TechNova».
 *   S714: validity per kind in months (certificates settings; 0 = forever) → reminder N days before the end (branch
 *   managers + the instructor), and on the end day: EXPIRED + a qualification it added is taken off the qualified list.
 * Pure helpers (validUntilOf, staffTitle, dueYears) are tested in tests/certificates-batch6.test.ts.
 */
import { isRealDay } from '@/lib/validation/day'
import { randomBytes } from 'crypto'
import { prisma } from '@/lib/prisma'
import { takeNumber } from '@/lib/ids/counter'
import { cairoToday } from '@/lib/dates/cairo'
import { canSeeTeacher, type Who } from '@/lib/places/server'
import { notifyUsers } from '@/lib/notifications/events'
import { certPrefixFor, makeVerifyCode } from './rules'
import { CertificateError } from './engine'
import { getCertSettings, STAFF_CERT_KINDS, type StaffCertKind } from './settings'

export type StaffScope = 'TRACK' | 'COURSE' | 'LEVEL'

// ── pure ──────────────────────────────────────────────────────────────────────────────────────────────────────────

/** YYYY-MM-DD + N months (the last day of a shorter month when needed); 0 months = null (forever). */
export function validUntilOf(issuedOn: string, months: number): string | null {
  if (!months) return null
  const [y, m, d] = issuedOn.split('-').map(Number)
  const t = new Date(Date.UTC(y, m - 1 + months, 1))
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate()
  t.setUTCDate(Math.min(d, last))
  return t.toISOString().slice(0, 10)
}

export function staffTitle(kind: StaffCertKind, o: { scopeName?: string | null; month?: string | null; years?: number | null; custom?: string | null }): string {
  if (o.custom?.trim()) return o.custom.trim().slice(0, 200)
  switch (kind) {
    case 'QUALIFICATION': return `مدرّب معتمد من TechNova${o.scopeName ? ` — ${o.scopeName}` : ''}`
    case 'TRAINING': return 'شهادة حضور تدريب'
    case 'EXCELLENCE': return `مدرّب الشهر${o.month ? ` — ${o.month}` : ''}`
    case 'SERVICE': return `شكر وتقدير — ${o.years ?? 1} ${o.years === 1 ? 'سنة' : o.years === 2 ? 'سنتين' : 'سنين'} مع TechNova`
    case 'ONBOARDING': return 'إتمام فترة التعيين بنجاح'
  }
}

/** Full years of service reached on `today` from the hire date (0 before the first anniversary). */
export function dueYears(hireDate: string, today: string): number {
  if (!isRealDay(hireDate) || hireDate > today) return 0
  let y = Number(today.slice(0, 4)) - Number(hireDate.slice(0, 4))
  if (today.slice(5) < hireDate.slice(5)) y--
  return Math.max(0, y)
}

// ── issue ─────────────────────────────────────────────────────────────────────────────────────────────────────────

async function scopeName(t: StaffScope | null, id: string | null): Promise<string | null> {
  if (!t || !id) return null
  if (t === 'TRACK') return (await prisma.track.findUnique({ where: { id }, select: { name: true } }))?.name ?? null
  if (t === 'COURSE') return (await prisma.academicSubject.findUnique({ where: { id }, select: { name: true } }))?.name ?? null
  const l = await prisma.level.findUnique({ where: { id }, select: { name: true, subject: { select: { name: true } } } })
  return l ? `${l.subject?.name ?? ''} — ${l.name}` : null
}

export interface StaffIssueInput {
  teacherId: string; kind: StaffCertKind; scopeType?: StaffScope | null; scopeId?: string | null
  title?: string | null; issuedOn?: string | null; note?: string | null; sourceKey?: string | null
}

/** One certificate. `sourceKey` (automatic ones) = never twice (kept in snapshot.source). */
export async function issueStaffCertificate(byUserId: string, input: StaffIssueInput) {
  if (!STAFF_CERT_KINDS.includes(input.kind)) throw new CertificateError('BAD', 'Pick the kind', 'اختار النوع', 400)
  const t = await prisma.teacher.findUnique({ where: { id: input.teacherId }, select: { id: true, userId: true, firstName: true, lastName: true, campusId: true, user: { select: { nameEn: true } } } })
  if (!t?.userId) throw new CertificateError('NOT_FOUND', 'Instructor not found', 'المدرب مش موجود', 404)
  const scopeType = input.kind === 'QUALIFICATION' ? (input.scopeType ?? null) : null
  const scopeId = scopeType ? (input.scopeId ?? null) : null
  if (input.kind === 'QUALIFICATION' && (!scopeType || !scopeId)) throw new CertificateError('BAD', 'Pick the track / course / level', 'اختار المسار / الكورس / المستوى', 400)
  if (input.sourceKey) {
    const had = await prisma.staffCertificate.findFirst({ where: { teacherId: t.id, kind: input.kind, note: input.sourceKey }, select: { id: true } })
    if (had) return { id: had.id, created: false }
  }
  const sName = await scopeName(scopeType, scopeId)
  if (scopeType && !sName) throw new CertificateError('NOT_FOUND', 'That track / course / level was not found', 'المسار / الكورس / المستوى مش موجود', 404)
  const issuedOn = input.issuedOn && isRealDay(input.issuedOn) ? input.issuedOn : cairoToday()
  const months = (await getCertSettings()).staffValidityMonths[input.kind]
  const title = staffTitle(input.kind, { scopeName: sName, custom: input.title, month: input.sourceKey?.startsWith('EXC:') ? input.sourceKey.slice(4) : null, years: input.sourceKey?.startsWith('SRV:') ? Number(input.sourceKey.split(':')[1]) : null })

  // a qualification puts him on the qualified list (substitutes); remember whether WE added the row (an expiry takes only ours off)
  let qualificationAdded: string | null = null
  if (scopeType && scopeId) {
    const where = { teacherId: t.id, trackId: scopeType === 'TRACK' ? scopeId : null, subjectId: scopeType === 'COURSE' ? scopeId : null, levelId: scopeType === 'LEVEL' ? scopeId : null }
    const has = await prisma.teacherQualifiedSubject.findFirst({ where, select: { id: true } })
    if (!has) qualificationAdded = (await prisma.teacherQualifiedSubject.create({ data: where, select: { id: true } })).id
  }
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const made = await prisma.$transaction(async (tx) => {
        const certificateNumber = await takeNumber(tx, { prefix: certPrefixFor(), pad: 5, table: 'StaffCertificate', column: 'certificateNumber' }, { resync: attempt > 0 })
        return tx.staffCertificate.create({
          data: {
            certificateNumber, verifyCode: makeVerifyCode((n) => randomBytes(n)), teacherId: t.id, userId: t.userId!, kind: input.kind, title,
            scopeType, scopeId, issuedOn, validUntil: validUntilOf(issuedOn, months), issuedById: byUserId, note: input.sourceKey ?? input.note?.slice(0, 300) ?? null,
            snapshot: { name: `${t.firstName} ${t.lastName}`.trim(), nameEn: t.user?.nameEn ?? null, scopeName: sName, qualificationAdded }, // S1008: the English name when the instructor wrote it
          },
          select: { id: true, certificateNumber: true, title: true },
        })
      })
      await notifyUsers([t.userId], 'STAFF_CERTIFICATE', {
        title: 'A new certificate', message: `You got a TechNova certificate: ${made.title}`, titleAr: 'شهادة جديدة 🎓', messageAr: `مبروك! خدت شهادة من TechNova: ${made.title}`, relatedId: made.id,
      })
      return { id: made.id, created: true, number: made.certificateNumber }
    } catch (e) {
      if ((e as { code?: string }).code === 'P2002' && attempt < 2) continue
      throw e
    }
  }
  throw new CertificateError('BUSY', 'Try again', 'جرّب تاني', 409)
}

export async function issueStaffByUser(user: Who, input: StaffIssueInput) {
  if (!(await canSeeTeacher(user, input.teacherId))) throw new CertificateError('NOT_FOUND', 'Instructor not found', 'المدرب مش موجود', 404)
  return issueStaffCertificate(user.id, { ...input, sourceKey: null })
}

// ── lists ─────────────────────────────────────────────────────────────────────────────────────────────────────────

const LIST = { id: true, certificateNumber: true, verifyCode: true, teacherId: true, kind: true, title: true, scopeType: true, scopeId: true, issuedOn: true, validUntil: true, status: true, snapshot: true, createdAt: true } as const

/** Staff screen: every instructor certificate the person may see (their places). */
export async function listStaffCertificates(user: Who) {
  const rows = await prisma.staffCertificate.findMany({ select: LIST, orderBy: { createdAt: 'desc' }, take: 1000 })
  const out = []
  const seen = new Map<string, boolean>()
  for (const r of rows) {
    if (!seen.has(r.teacherId)) seen.set(r.teacherId, await canSeeTeacher(user, r.teacherId))
    if (seen.get(r.teacherId)) out.push({ ...r, verifyCode: undefined, name: (r.snapshot as { name?: string } | null)?.name ?? '' })
  }
  return out
}

/** The instructor's own certificates (with the proof link parts). */
export async function myStaffCertificates(userId: string) {
  const rows = await prisma.staffCertificate.findMany({ where: { userId, status: { in: ['VALID', 'EXPIRED'] } }, select: LIST, orderBy: { createdAt: 'desc' } })
  return rows.map((r) => ({ ...r, name: (r.snapshot as { name?: string } | null)?.name ?? '' }))
}

export async function revokeStaffCertificate(user: Who, id: string, reason: string) {
  const c = await prisma.staffCertificate.findUnique({ where: { id }, select: { id: true, teacherId: true, status: true, snapshot: true } })
  if (!c || !(await canSeeTeacher(user, c.teacherId))) throw new CertificateError('NOT_FOUND', 'Certificate not found', 'الشهادة مش موجودة', 404)
  if (c.status !== 'VALID') throw new CertificateError('BAD', 'Already ended', 'الشهادة خلصت أو اتلغت قبل كده', 400)
  if (reason.trim().length < 3) throw new CertificateError('BAD', 'Write the reason', 'اكتب السبب', 400)
  await prisma.staffCertificate.update({ where: { id }, data: { status: 'REVOKED', endedAt: new Date(), revokedReason: reason.trim().slice(0, 300) } })
  await dropQualification(c.snapshot)
}

/** Takes off the qualified-list row this certificate added (only ours; one added by hand stays). */
async function dropQualification(snapshot: unknown) {
  const q = (snapshot as { qualificationAdded?: string | null } | null)?.qualificationAdded
  if (q) await prisma.teacherQualifiedSubject.delete({ where: { id: q } }).catch(() => undefined)
}

// ── daily job (S714 + automatic kinds) ─────────────────────────────────────────────────────────────────────────────

async function managersOf(teacherId: string): Promise<string[]> {
  const t = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { campusId: true } })
  const bms = t?.campusId ? await prisma.branchManager.findMany({ where: { campusId: t.campusId, user: { isActive: true } }, select: { userId: true } }) : []
  return bms.length ? bms.map((b) => b.userId) : (await prisma.user.findMany({ where: { role: 'ADMIN', isActive: true }, select: { id: true } })).map((u) => u.id)
}

export async function staffCertDailyJob() {
  const today = cairoToday()
  const s = await getCertSettings()
  const soon = new Date(Date.now() + s.staffRemindDays * 86_400_000).toISOString().slice(0, 10)
  let reminded = 0, ended = 0
  // 1) ending soon → the branch managers + the instructor, once
  const ending = await prisma.staffCertificate.findMany({ where: { status: 'VALID', remindedAt: null, validUntil: { not: null, lte: soon, gte: today } }, select: { id: true, teacherId: true, userId: true, title: true, validUntil: true, snapshot: true } })
  for (const c of ending) {
    const name = (c.snapshot as { name?: string } | null)?.name ?? ''
    await notifyUsers([...(await managersOf(c.teacherId)), c.userId], 'STAFF_CERTIFICATE', {
      title: 'An instructor certificate ends soon', message: `${name}: «${c.title}» ends on ${c.validUntil}. Renew it if he is still qualified.`,
      titleAr: 'شهادة مدرب قربت تخلص', messageAr: `${name}: «${c.title}» بتخلص يوم ${c.validUntil}. جدّدها لو لسه مؤهل.`, relatedId: c.id,
    })
    await prisma.staffCertificate.update({ where: { id: c.id }, data: { remindedAt: new Date() } })
    reminded++
  }
  // 2) ended → EXPIRED (+ the qualification it added comes off the qualified list)
  const over = await prisma.staffCertificate.findMany({ where: { status: 'VALID', validUntil: { not: null, lt: today } }, select: { id: true, snapshot: true } })
  for (const c of over) {
    await prisma.staffCertificate.update({ where: { id: c.id }, data: { status: 'EXPIRED', endedAt: new Date() } })
    await dropQualification(c.snapshot)
    ended++
  }
  const auto = await automaticStaffCertificates(today).catch((e) => { console.error('[STAFF_CERT_AUTO]', e); return { excellence: 0, service: 0, onboarding: 0 } })
  return { reminded, ended, ...auto }
}

/** Instructor of the month (team rankings), each year of service (hire date), onboarding done (all first-week tasks DONE). */
async function automaticStaffCertificates(today: string) {
  let excellence = 0, service = 0, onboarding = 0
  // instructor of the month: from the 2nd of the month, for the month that just finished
  if (Number(today.slice(8)) >= 2) {
    const { teamRankings } = await import('@/lib/team/engine')
    const r = await teamRankings({ id: 'staff-certificates', role: 'SUPER_ADMIN' })
    const best = r?.honour.instructor
    if (best?.id) { const m = await issueStaffCertificate('system', { teacherId: best.id, kind: 'EXCELLENCE', sourceKey: `EXC:${r!.month}` }).catch(() => null); if (m?.created) excellence++ }
  }
  // years of service: active instructors with a hire date in their staff file
  const files = await prisma.staffFile.findMany({ where: { hireDate: { not: null } }, select: { userId: true, hireDate: true } })
  const teachers = new Map((await prisma.teacher.findMany({ where: { userId: { in: files.map((f) => f.userId) }, user: { isActive: true } }, select: { id: true, userId: true } })).map((t) => [t.userId!, t.id]))
  for (const f of files) {
    const tid = teachers.get(f.userId)
    const years = tid ? dueYears(f.hireDate!, today) : 0
    if (!tid || years < 1) continue
    const m = await issueStaffCertificate('system', { teacherId: tid, kind: 'SERVICE', sourceKey: `SRV:${years}` }).catch(() => null)
    if (m?.created) service++
  }
  // onboarding done: every ONBOARD:<userId>:<i> task of an instructor is DONE
  const tasks = await prisma.workTask.findMany({ where: { sourceKey: { startsWith: 'ONBOARD:' } }, select: { sourceKey: true, status: true } })
  const byUser = new Map<string, { all: number; done: number }>()
  for (const t of tasks) {
    const uid = t.sourceKey!.split(':')[1]
    const x = byUser.get(uid) ?? { all: 0, done: 0 }
    x.all++; if (t.status === 'DONE') x.done++
    byUser.set(uid, x)
  }
  const done = [...byUser].filter(([, x]) => x.all > 0 && x.all === x.done).map(([u]) => u)
  if (done.length) {
    const ts = await prisma.teacher.findMany({ where: { userId: { in: done } }, select: { id: true } })
    for (const t of ts) { const m = await issueStaffCertificate('system', { teacherId: t.id, kind: 'ONBOARDING', sourceKey: 'ONB' }).catch(() => null); if (m?.created) onboarding++ }
  }
  return { excellence, service, onboarding }
}

// ── public check (the same /verify page) ──────────────────────────────────────────────────────────────────────────

export async function staffCertForCheck(number: string) {
  return prisma.staffCertificate.findUnique({ where: { certificateNumber: number }, select: { certificateNumber: true, verifyCode: true, title: true, kind: true, issuedOn: true, validUntil: true, status: true, snapshot: true } })
}
