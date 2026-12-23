/**
 * P1 passport (owner decisions 2026-10-12). Server-only. Pure rules: lib/passport/rules.ts.
 * - Every student gets a passport (number by join year) the first time it is opened or checked.
 * - Automatic stamps are checked when the passport is opened, after a level result and by the daily job; the first
 *   check of a student is silent (no flood of notifications for old achievements), later stamps notify the family.
 * - A graduated track also gets a graduation certificate (same TN-CERT numbering, hidden until revealed like the others).
 * - Printing (booklet, passport PDF, transcript) is staff only and logged with a copy number; families only look.
 */

import { NOT_PAPER } from '@/lib/certificates/title'
import { withNamedLock } from '@/lib/db/named-lock'
import { canSeeStudent } from '@/lib/places/server'
import { randomBytes } from 'crypto'
import QRCode from 'qrcode'
import type { Prisma, Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { campusScope } from '@/lib/academic/api-helpers'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { getTeacherByUserId, getTeacherClassSectionIds } from '@/lib/academic/teacher-scope'
import { studentAttendanceTimeline } from '@/lib/attendance/timeline'
import { nextInSequence } from '@/lib/ids/sequence'
import { issueCertificate } from '@/lib/certificates/engine'
import { scopeKeyOf } from '@/lib/certificates/rules'
import { forChild, notifyFamilies } from '@/lib/notifications/events'
import { studentViewer } from '@/lib/students/access'
import { studentSkills } from '@/lib/reports/lms-summary'
import { groupLessons } from '@/lib/lms/engine'
import { groupAssignments } from '@/lib/assignments/engine'
import { homeworkStats } from '@/lib/lms/analytics-calc'
import { normalizeCardCode } from '@/lib/cards/rules'
import {
  BUILTIN_STAMPS, OLD_WELCOME_LOOK, autoAwards, canGive, eventOpen, longestStreak, nextStamp, passportPrefix, shareExpiry, tracksGraduated, type Facts,
} from './rules'
import { cairoToday } from '@/lib/dates/cairo'
import { staffNames } from '@/lib/contacts/contact-log'
import { DEFAULT_FIELDS, DEFAULT_SEASONS, normalizeFields, learningHours, passportEdition, placeLabel, type FieldKey, type FieldShow, type Season } from './book'
import { ageOn } from '@/lib/profile/rules'

type User = { id: string; role: string; campusId?: string | null }
export interface Outcome<T = undefined> { ok: boolean; code?: string; message?: string; value?: T }
const fail = (code: string, message: string) => ({ ok: false, code, message })
const DAY = 86_400_000

// ───────────────────────── settings ─────────────────────────

export interface PassportSettings {
  trackRequired: Record<string, string[]>
  trackColors: Record<string, string>
  shareDays: number
  bookletPrice: number | null
  companyStampUrl: string | null
  signatureUrl: string | null
  signatureName: string
  // owner 28/11 (S49): the new passport
  coverTitleEn: string
  coverTitleAr: string
  sealMode: 'DRAWN' | 'IMAGE' | 'NONE'
  sealTop: string
  sealBottom: string
  fields: Record<FieldKey, FieldShow>
  seasons: Season[]
  stampsPerBook: number
  sessionMinutes: number
  youngUntil: number
}
const KEY = 'passport.settings'
export const PASSPORT_DEFAULTS: PassportSettings = {
  trackRequired: {}, trackColors: {}, shareDays: 30, bookletPrice: null, companyStampUrl: null, signatureUrl: null, signatureName: '',
  coverTitleEn: 'TechNova Passport', coverTitleAr: 'جواز سفر TechNova', sealMode: 'DRAWN', sealTop: 'TECHNOVA · HURGHADA', sealBottom: 'تكنوفا · الغردقة',
  fields: DEFAULT_FIELDS, seasons: DEFAULT_SEASONS, stampsPerBook: 24, sessionMinutes: 60, youngUntil: 8,
}
export const getPassportSettings = async (): Promise<PassportSettings> => {
  const v = { ...PASSPORT_DEFAULTS, ...(await getSetting<Partial<PassportSettings>>(KEY, {})) }
  return { ...v, fields: normalizeFields(v.fields), seasons: Array.isArray(v.seasons) ? v.seasons : DEFAULT_SEASONS }
}
export const savePassportSettings = (v: PassportSettings, userId: string) => setSetting(KEY, v, userId)

// ───────────────────────── stamps library ─────────────────────────

let welcomeLookChecked = false
/** Creates the ready-made stamps that are missing (never overwrites the admin's edits). */
export async function ensureBuiltinStamps() {
  // د5 S429: the old «🛬 Welcome» becomes the «🎫 boarding pass» once — only while the admin never edited it
  if (!welcomeLookChecked) {
    welcomeLookChecked = true
    const w = BUILTIN_STAMPS.find((b) => b.code === 'WELCOME')!
    await prisma.passportStamp.updateMany({ where: { code: 'WELCOME', nameEn: OLD_WELCOME_LOOK.nameEn, icon: OLD_WELCOME_LOOK.icon }, data: { nameEn: w.nameEn, nameAr: w.nameAr, icon: w.icon, color: w.color } }).catch(() => undefined)
  }
  if ((await prisma.passportStamp.count({ where: { code: { not: null } } })) >= BUILTIN_STAMPS.length) return
  const have = new Set((await prisma.passportStamp.findMany({ where: { code: { not: null } }, select: { code: true } })).map((s) => s.code))
  for (const [i, b] of BUILTIN_STAMPS.entries()) {
    if (have.has(b.code)) continue
    await prisma.passportStamp.create({
      data: { code: b.code, nameEn: b.nameEn, nameAr: b.nameAr, kind: b.kind, rule: b.rule ?? null, threshold: b.threshold ?? null, shape: b.shape, color: b.color, icon: b.icon, repeatable: !!b.repeatable, givers: (b.givers ?? []) as Prisma.InputJsonValue, order: i },
    }).catch(() => undefined)
  }
}

// ───────────────────────── passport ─────────────────────────

export async function ensurePassport(studentId: string) {
  const existing = await prisma.studentPassport.findUnique({ where: { studentId } })
  if (existing) return existing
  const st = await prisma.student.findUnique({ where: { id: studentId }, select: { admissionDate: true, createdAt: true } })
  if (!st) return null
  const year = (st.admissionDate ?? st.createdAt).getUTCFullYear()
  for (let i = 0; i < 5; i++) {
    const rows = await prisma.studentPassport.findMany({ where: { number: { startsWith: passportPrefix(year) } }, select: { number: true } })
    const number = nextInSequence(rows.map((r) => r.number), passportPrefix(year), 4)
    try {
      return await prisma.studentPassport.create({ data: { studentId, number } })
    } catch {
      const again = await prisma.studentPassport.findUnique({ where: { studentId } })
      if (again) return again
    }
  }
  return null
}

// ───────────────────────── facts ─────────────────────────

const pctOf = (s: number | null, m: number | null) => (s != null && m ? (s / m) * 100 : null)

async function collectFacts(studentId: string, settings: PassportSettings): Promise<Facts | null> {
  const st = await prisma.student.findUnique({ where: { id: studentId }, select: { admissionDate: true, createdAt: true } })
  if (!st) return null
  const [results, sessions, stars, gallery, referrals, renewals, active, attempts] = await Promise.all([
    prisma.studentLevelResult.findMany({
      where: { passed: true, studentEnrollment: { studentId } },
      select: { updatedAt: true, studentEnrollment: { select: { classSection: { select: { currentCycleNumber: true, level: { select: { id: true, name: true, numberOfMonths: true, pricingType: true, subject: { select: { name: true, trackId: true } } } } } } } } },
    }),
    prisma.enrollmentAttendanceRecord.count({ where: { studentEnrollment: { studentId }, status: { in: ['PRESENT', 'LATE'] } } }),
    prisma.sessionReportStudent.count({ where: { studentId, star: true, report: { status: 'SENT' } } }),
    prisma.assignmentSubmission.count({ where: { studentId, galleryStatus: 'APPROVED' } }),
    prisma.referral.count({ where: { rewardStudentId: studentId, rewardedAt: { not: null } } }),
    prisma.renewalRequest.findMany({ where: { studentId, status: 'YES', respondedAt: { not: null } }, select: { respondedAt: true, discountAssignmentId: true, classSectionId: true } }),
    prisma.studentEnrollment.count({ where: { studentId, status: 'ACTIVE', classSection: { status: 'ACTIVE' } } }),
    prisma.quizAttempt.findMany({ where: { studentId, status: 'GRADED' }, select: { blockId: true, score: true, maxScore: true } }),
  ])
  // levels finished (passed in the level's last month, or a one-payment level)
  const levelsPassed = new Map<string, Facts['levelsPassed'][number]>()
  for (const r of results) {
    const g = r.studentEnrollment.classSection
    const l = g.level
    if (!l) continue
    const complete = l.pricingType === 'FULL_LEVEL' || g.currentCycleNumber >= l.numberOfMonths
    if (!complete || levelsPassed.has(l.id)) continue
    levelsPassed.set(l.id, { levelId: l.id, label: `${l.subject?.name ?? ''} · ${l.name}`, trackId: l.subject?.trackId ?? null, at: r.updatedAt })
  }
  const tracks = await prisma.track.findMany({ select: { id: true, name: true, courses: { select: { id: true, levels: { select: { id: true, order: true }, orderBy: { order: 'desc' }, take: 1 } } } } })
  const graduated = tracksGraduated(
    tracks.map((t) => ({ id: t.id, name: t.name, courses: t.courses.map((c) => ({ id: c.id, lastLevelId: c.levels[0]?.id ?? null })) })),
    settings.trackRequired, [...levelsPassed.values()],
  )
  const timeline = await studentAttendanceTimeline(studentId, { limit: 60 })
  const perfectMonths = timeline.groups.filter((g) => g.finished && g.perfect && g.sessions.length).map((g) => ({ groupId: g.classSectionId, label: `${g.course ?? g.group} · ${g.level ?? ''}` }))
  // homework: finished months of the last 120 days where every due homework was handed in on time
  const homeworkMonths: Facts['homeworkMonths'] = []
  const since = Date.now() - 120 * DAY
  for (const g of timeline.groups.filter((x) => x.finished && x.sessions.length && new Date(`${x.sessions[x.sessions.length - 1].date}T00:00:00Z`).getTime() >= since).slice(0, 8)) {
    const gl = await groupLessons(g.classSectionId).catch(() => null)
    if (!gl?.edition) continue
    const inMonth = new Set<string>(gl.sessions.filter((s) => s.number >= gl.range.from && s.number <= gl.range.to).map((s) => s.id as string))
    const due = (await groupAssignments(g.classSectionId, { lessons: gl })).filter((a) => inMonth.has(a.sessionId) && a.dueAt && a.dueAt <= new Date()).map((a) => ({ blockId: a.blockId, dueAt: a.dueAt! }))
    if (!due.length) continue
    const subs = await prisma.assignmentSubmission.findMany({ where: { classSectionId: g.classSectionId, studentId, blockId: { in: due.map((x) => x.blockId) } }, select: { blockId: true, studentId: true, status: true, late: true, submittedAt: true, gradedAt: true, gradedById: true, score: true, maxScore: true } })
    if (homeworkStats([studentId], due, subs).onTime === due.length) homeworkMonths.push({ groupId: g.classSectionId, label: `${g.course ?? g.group} · ${g.level ?? ''}` })
  }
  // quizzes with a best try of 90%+
  const best = new Map<string, number>()
  for (const a of attempts) { const p = pctOf(a.score, a.maxScore); if (p != null) best.set(a.blockId, Math.max(best.get(a.blockId) ?? 0, p)) }
  // best skill (any level the student studied)
  let bestSkillPercent: number | null = null
  const byCourse = new Map<string, string[]>()
  for (const g of timeline.groups) {
    const grp = await prisma.classSection.findUnique({ where: { id: g.classSectionId }, select: { level: { select: { subjectId: true } } } })
    const sub = grp?.level?.subjectId
    if (sub) byCourse.set(sub, [...(byCourse.get(sub) ?? []), g.classSectionId])
  }
  for (const [subjectId, groupIds] of byCourse) {
    const sk = await studentSkills(studentId, groupIds, subjectId).catch(() => null)
    for (const s of sk?.scores ?? []) if (s.percent != null && s.items >= 3) bestSkillPercent = Math.max(bestSkillPercent ?? 0, s.percent)
  }
  // early renewal: YES before the group's end (or with the early-renewal discount)
  let earlyRenewals = 0
  for (const r of renewals) {
    if (r.discountAssignmentId) { earlyRenewals++; continue }
    const g = await prisma.classSection.findUnique({ where: { id: r.classSectionId }, select: { expectedEndDate: true } })
    if (!g?.expectedEndDate || r.respondedAt! < g.expectedEndDate) earlyRenewals++
  }
  return {
    joinedAt: st.admissionDate ?? st.createdAt,
    levelsPassed: [...levelsPassed.values()],
    tracksGraduated: graduated,
    sessions, perfectMonths, stars, galleryProjects: gallery, homeworkMonths,
    quizzesAbove90: [...best.values()].filter((p) => p >= 90).length,
    bestSkillPercent, referrals, earlyRenewals, hasActiveGroup: active > 0,
    ...(await extraFacts(studentId, attempts)),
  }
}

/** owner 28/11: facts for the newer automatic conditions (streak, homework, perfect quizzes, certificates, recorded, events, collector). */
async function extraFacts(studentId: string, attempts: { blockId: string; score: unknown; maxScore: unknown }[]) {
  const [marks, handedIn, certs, recorded, events, taken, acts, nova, daily] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { studentId } }, select: { status: true, attendanceDate: true }, orderBy: { attendanceDate: 'asc' }, take: 2000 }),
    prisma.assignmentSubmission.count({ where: { studentId, submittedAt: { not: null } } }),
    prisma.certificate.count({ where: { studentId, status: 'VALID', ...NOT_PAPER } }),
    prisma.certificate.count({ where: { studentId, status: 'VALID', remarks: { startsWith: 'RECORDED:' } } }),
    prisma.studentStamp.count({ where: { studentId, source: 'EVENT' } }),
    prisma.studentStamp.count({ where: { studentId, stamp: { rule: { not: 'COLLECTOR' } } } }),
    // item 7: interactive activities with the full score (a flagged score never counts)
    prisma.h5PResult.findMany({ where: { studentId, flag: null, maxScore: { gt: 0 } }, select: { blockId: true, score: true, maxScore: true } }),
    // S2054: Nova points + brain gym days
    prisma.novaPoint.aggregate({ where: { studentId, voidedAt: null }, _sum: { xp: true } }).catch(() => null),
    prisma.dailyPlay.findMany({ where: { studentId }, distinct: ['day'], select: { day: true }, take: 5000 }).catch(() => [] as { day: string }[]),
  ])
  const best = new Map<string, number>()
  for (const a of attempts) { const pc = pctOf(a.score as never, a.maxScore as never); if (pc != null) best.set(a.blockId, Math.max(best.get(a.blockId) ?? 0, pc)) }
  return {
    bestStreak: longestStreak(marks.map((m) => m.status)),
    homeworkHandedIn: handedIn,
    quizzesPerfect: [...best.values()].filter((x) => x >= 100).length,
    activitiesPerfect: new Set(acts.filter((x) => (x.score ?? 0) >= (x.maxScore ?? 0)).map((x) => x.blockId)).size,
    certificates: certs,
    recordedFinished: recorded,
    eventStamps: events,
    stampsTaken: taken,
    novaXp: nova?._sum.xp ?? 0,
    dailyDays: daily.length,
  }
}

// ───────────────────────── awarding ─────────────────────────

async function graduationCertificate(studentId: string, trackId: string, trackName: string) {
  await withNamedLock(`tn-grad:${studentId}:${trackId}`, () => graduationOnce(studentId, trackId, trackName), () => undefined, 30)
}

async function graduationOnce(studentId: string, trackId: string, trackName: string) {
  const tag = `TRACK_GRADUATION:${trackId}`
  if (await prisma.certificate.findFirst({ where: { studentId, remarks: tag } })) return
  // 9-ب: one engine (number lock, secret code, frozen copy, one per scope)
  await issueCertificate({ studentId, type: 'ACHIEVEMENT', title: `${trackName} — Track Graduation`, issuedBy: 'system', remarks: tag, scopeKey: scopeKeyOf('TRACK', trackId), isRevealed: false })
}

/** owner 28/11: the facts of the last check (the passport page shows «the next stamp» from them; 2 minutes). */
const lastFacts = new Map<string, { at: number; facts: Facts }>()
const factsOf = (studentId: string) => { const x = lastFacts.get(studentId); return x && Date.now() - x.at < 120_000 ? x.facts : null }

/** Checks every automatic stamp for one student; returns how many new stamps were given. */
export async function evaluateStamps(studentId: string): Promise<number> {
  await ensureBuiltinStamps()
  const passport = await ensurePassport(studentId)
  if (!passport) return 0
  const settings = await getPassportSettings()
  const facts = await collectFacts(studentId, settings)
  if (!facts) return 0
  lastFacts.set(studentId, { at: Date.now(), facts })
  const stamps = await prisma.passportStamp.findMany({ where: { kind: 'AUTO', active: true } })
  const have = new Set((await prisma.studentStamp.findMany({ where: { studentId }, select: { stampId: true, refKey: true } })).map((x) => `${x.stampId}|${x.refKey}`))
  const fresh: { name: string; nameAr: string; label?: string }[] = []
  for (const s of stamps) {
    for (const a of autoAwards({ rule: s.rule, threshold: s.threshold, repeatable: s.repeatable }, facts, new Date(), settings.trackColors)) {
      if (have.has(`${s.id}|${a.refKey}`)) continue
      try {
        await prisma.studentStamp.create({ data: { stampId: s.id, studentId, refKey: a.refKey, label: a.label ?? null, color: a.color ?? null, source: 'AUTO' } })
        fresh.push({ name: s.nameEn, nameAr: s.nameAr || s.nameEn, label: a.label })
      } catch { /* given at the same moment by another check */ }
    }
  }
  for (const t of facts.tracksGraduated) await graduationCertificate(studentId, t.trackId, t.name).catch((e) => console.error('[PASSPORT_GRAD_CERT]', e))
  if (!passport.evaluatedAt) await prisma.studentPassport.update({ where: { id: passport.id }, data: { evaluatedAt: new Date() } })
  else if (fresh.length) {
    await notifyFamilies([studentId], 'PASSPORT_STAMP', (st) => ({
      title: 'New stamp in the passport',
      titleAr: 'ختم جديد في الجواز',
      message: `${st.firstName} got a new stamp: ${fresh.map((f) => (f.label ? `${f.name} (${f.label})` : f.name)).join(', ')}.`,
      messageAr: `${st.firstName} ${forChild(st, 'خد', 'خدت')} ${fresh.length === 1 ? 'ختم جديد' : fresh.length === 2 ? 'ختمين جداد' : 'أختام جديدة'}: ${fresh.map((f) => (f.label ? `${f.nameAr} (${f.label})` : f.nameAr)).join('، ')}.`,
      relatedId: studentId,
    }), { includeStudent: true })
  }
  return fresh.length
}

/** Daily job: students with activity in the last 2 days. */
export async function evaluateRecentStudents() {
  const since = new Date(Date.now() - 2 * DAY)
  const ids = new Set<string>()
  // S2054: also children whose certificate, event stamp, recorded course, referral, Nova points or brain gym moved lately
  const [att, res, subs, certs, stamps, nova, plays, refs] = await Promise.all([
    prisma.enrollmentAttendanceRecord.findMany({ where: { createdAt: { gte: since } }, select: { studentEnrollment: { select: { studentId: true } } }, take: 3000 }),
    prisma.studentLevelResult.findMany({ where: { updatedAt: { gte: since } }, select: { studentEnrollment: { select: { studentId: true } } }, take: 1000 }),
    prisma.assignmentSubmission.findMany({ where: { updatedAt: { gte: since } }, select: { studentId: true }, take: 2000 }),
    prisma.certificate.findMany({ where: { createdAt: { gte: since } }, select: { studentId: true }, take: 1000 }),
    prisma.studentStamp.findMany({ where: { awardedAt: { gte: since }, source: { not: 'AUTO' } }, select: { studentId: true }, take: 1000 }),
    prisma.novaPoint.findMany({ where: { createdAt: { gte: since } }, distinct: ['studentId'], select: { studentId: true }, take: 2000 }).catch(() => []),
    prisma.dailyPlay.findMany({ where: { createdAt: { gte: since } }, distinct: ['studentId'], select: { studentId: true }, take: 2000 }).catch(() => []),
    prisma.referral.findMany({ where: { rewardedAt: { gte: since } }, select: { rewardStudentId: true }, take: 500 }).catch(() => []),
  ])
  att.forEach((a) => ids.add(a.studentEnrollment.studentId)); res.forEach((r) => ids.add(r.studentEnrollment.studentId)); subs.forEach((s) => ids.add(s.studentId))
  for (const r of [...certs, ...stamps, ...nova, ...plays]) if (r.studentId) ids.add(r.studentId)
  for (const r of refs as { rewardStudentId: string | null }[]) if (r.rewardStudentId) ids.add(r.rewardStudentId)
  let given = 0
  for (const id of [...ids].slice(0, 400)) given += await evaluateStamps(id).catch(() => 0)
  return { students: ids.size, given }
}

/** Staff who may manage this student's passport (give stamps, print): admins, the branch, the student's instructors. */
export async function canManageStudent(user: User, studentId: string): Promise<boolean> {
  const role = user.role as Role
  if (role === 'SUPER_ADMIN' || role === 'ADMIN' || role === 'BRANCH_MANAGER' || role === 'SECRETARY') return canSeeStudent(user, studentId)
  if (role === 'TEACHER') {
    const t = await getTeacherByUserId(user.id)
    if (!t) return false
    return (await prisma.studentEnrollment.count({ where: { studentId, classSectionId: { in: await getTeacherClassSectionIds(t.id) } } })) > 0
  }
  return false
}

/** MANUAL stamp to some students (the role must be one of the stamp's givers). */
export async function giveStamp(user: User, stampId: string, studentIds: string[], note: string | null): Promise<Outcome<{ given: number }>> {
  const s = await prisma.passportStamp.findUnique({ where: { id: stampId } })
  if (!s || !s.active) return fail('NOT_FOUND', 'Stamp not found · الختم مش موجود')
  if (s.kind !== 'MANUAL') return fail('INVALID', 'This stamp is not given by hand · الختم ده مابيتدّاش بالإيد')
  if (!canGive(s.givers, user.role)) return fail('FORBIDDEN', 'Your role cannot give this stamp · دورك مايدّيش الختم ده')
  let given = 0
  for (const id of [...new Set(studentIds)].slice(0, 200)) {
    if (!(await canManageStudent(user, id))) continue
    if (!(await ensurePassport(id))) continue
    const refKey = s.repeatable ? cairoToday() : ''
    try {
      await prisma.studentStamp.create({ data: { stampId, studentId: id, refKey, source: 'MANUAL', awardedById: user.id, note: note?.slice(0, 300) || null } })
      given++
      await notifyFamilies([id], 'PASSPORT_STAMP', (st) => ({ title: 'New stamp in the passport', titleAr: 'ختم جديد في الجواز', message: `${st.firstName} got a new stamp: ${s.nameEn}.`, messageAr: `${st.firstName} ${forChild(st, 'خد', 'خدت')} ختم جديد: ${s.nameAr || s.nameEn}.`, relatedId: id }), { includeStudent: true })
    } catch { /* already has it */ }
  }
  return { ok: true, value: { given } }
}

/** EVENT stamp by scanning the student card (TN-QR / old ESA-QR) on the event day. */
export async function scanEventStamp(user: User, stampId: string, code: string): Promise<Outcome<{ student: string; already: boolean }>> {
  const s = await prisma.passportStamp.findUnique({ where: { id: stampId } })
  if (!s || !s.active) return fail('NOT_FOUND', 'Stamp not found · الختم مش موجود')
  if (s.kind !== 'EVENT') return fail('INVALID', 'This is not an event stamp · ده مش ختم فعالية')
  if (!canGive(s.givers, user.role)) return fail('FORBIDDEN', 'Your role cannot give this stamp · دورك مايدّيش الختم ده')
  if (!eventOpen(s, new Date())) return fail('CLOSED', 'This event stamp is not open today · ختم الفعالية ده مش مفتوح النهارده')
  const clean = normalizeCardCode(code)
  if (!/^(tn|esa)-qr-/i.test(clean)) return fail('INVALID', 'This is not a student card · ده مش كارنيه طالب')
  const st = await prisma.student.findFirst({ where: { idCardQRCode: clean, isActive: true }, select: { id: true, firstName: true, lastName: true, campusId: true } })
  if (!st) return fail('NOT_FOUND', 'Student card not found · الكارنيه ده مش متسجل')
  if (user.role !== 'TEACHER' && !(await canSeeStudent(user, st.id))) return fail('FORBIDDEN', 'This student is from another place · الطالب ده من مكان تاني')
  // S1332 (owner 18/12): an instructor gives an event stamp only from the page of an event he works in (the card scan
  // there = the stamp of THAT event, lib/events/engine.ts stampByCard), never a stamp of the library
  if (user.role === 'TEACHER') return fail('FORBIDDEN', 'Instructors stamp from the event page (scan the card at the door) · المدرّب بيختم من صفحة الفعالية (امسح الكارنيه على الباب)')
  await ensurePassport(st.id)
  const refKey = s.repeatable ? cairoToday(s.eventFrom ?? new Date()) : ''
  let already = false
  try {
    await prisma.studentStamp.create({ data: { stampId, studentId: st.id, refKey, source: 'EVENT', awardedById: user.id } })
    await notifyFamilies([st.id], 'PASSPORT_STAMP', (x) => ({ title: 'New stamp in the passport', titleAr: 'ختم جديد في الجواز', message: `${x.firstName} got a new stamp: ${s.nameEn}.`, messageAr: `${x.firstName} ${forChild(x, 'خد', 'خدت')} ختم جديد: ${s.nameAr || s.nameEn}.`, relatedId: st.id }), { includeStudent: true })
  } catch { already = true }
  return { ok: true, value: { student: `${st.firstName} ${st.lastName}`.trim(), already } }
}

// ───────────────────────── the passport book (owner 28/11, S49) ─────────────────────────

export interface BookData {
  age: number | null
  placeEn: string; placeAr: string
  school: string | null
  firstSession: Date | null
  hours: number
  projects: number
  certificates: number
  tracks: string[]
  /** «My trips»: every level finished (DONE) and the ones running now (FLYING) */
  trips: { id: string; course: string; level: string; track: string | null; color: string; status: 'DONE' | 'FLYING'; from: Date; to: Date | null }[]
  /** a visa page for every track the child entered */
  visas: { trackId: string; name: string; color: string; since: Date; graduated: boolean }[]
  young: boolean
}

/** Everything the data page, «My trips» and the visas need. Never money, never phone numbers. */
/** S53 (28/11): the page's numbers are kept 2 minutes (a child closing and opening the passport does not recount). */
const bookCache = new Map<string, { at: number; key: string; data: BookData | null }>()
export async function bookData(studentId: string, settings: PassportSettings): Promise<BookData | null> {
  const key = `${settings.sessionMinutes}|${settings.youngUntil}|${JSON.stringify(settings.trackColors)}`
  const hit = bookCache.get(studentId)
  if (hit && hit.key === key && Date.now() - hit.at < 120_000) return hit.data
  const data = await computeBookData(studentId, settings)
  if (bookCache.size > 2000) bookCache.clear()
  bookCache.set(studentId, { at: Date.now(), key, data })
  return data
}

async function computeBookData(studentId: string, settings: PassportSettings): Promise<BookData | null> {
  const st = await prisma.student.findUnique({ where: { id: studentId }, select: { dateOfBirth: true, schoolName: true, campus: { select: { name: true, kind: true } } } })
  if (!st) return null
  const [enrollments, results, projects, certs, grads, first] = await Promise.all([
    prisma.studentEnrollment.findMany({
      where: { studentId },
      orderBy: { createdAt: 'asc' },
      select: {
        id: true, status: true, createdAt: true, deliveryMode: true,
        classSection: { select: { status: true, sessionMinutes: true, deliveryMode: true, campus: { select: { name: true, kind: true } }, level: { select: { id: true, name: true, subject: { select: { name: true, trackId: true, track: { select: { name: true, color: true } } } } } } } },
        _count: { select: { attendanceRecords: { where: { status: { in: ['PRESENT', 'LATE'] } } } } },
      },
    }),
    prisma.studentLevelResult.findMany({ where: { passed: true, studentEnrollment: { studentId } }, orderBy: { updatedAt: 'asc' }, select: { updatedAt: true, studentEnrollment: { select: { id: true, createdAt: true } } } }),
    prisma.assignmentSubmission.count({ where: { studentId, galleryStatus: 'APPROVED' } }),
    prisma.certificate.count({ where: { studentId, status: 'VALID', isRevealed: true, ...NOT_PAPER } }),
    prisma.certificate.findMany({ where: { studentId, status: 'VALID', remarks: { startsWith: 'TRACK_GRADUATION:' } }, select: { remarks: true } }),
    prisma.enrollmentAttendanceRecord.findFirst({ where: { studentEnrollment: { studentId }, status: { in: ['PRESENT', 'LATE'] } }, orderBy: { attendanceDate: 'asc' }, select: { attendanceDate: true } }),
  ])
  const colorOf = (trackId: string | null | undefined, own: string | null | undefined) => (trackId && settings.trackColors[trackId]) || own || '#1E7FA0'
  const hours = learningHours(enrollments.flatMap((e) => Array.from({ length: e._count.attendanceRecords }, () => ({ minutes: e.classSection.sessionMinutes }))), settings.sessionMinutes)
  // place = the running group's place (a partner school shows as partner, online groups as online), else the student's branch
  const live = [...enrollments].reverse().find((e) => e.status === 'ACTIVE' && e.classSection.status === 'ACTIVE')
  const pl = live ? { name: live.classSection.campus?.name ?? '', kind: live.classSection.campus?.kind ?? null, online: live.deliveryMode === 'ONLINE' || live.classSection.deliveryMode === 'ONLINE' } : st.campus ? { name: st.campus.name, kind: st.campus.kind, online: false } : null
  const passedAt = new Map(results.map((r) => [r.studentEnrollment.id, r.updatedAt]))
  const trips: BookData['trips'] = []
  const seenLevels = new Set<string>()
  for (const e of enrollments) {
    const l = e.classSection.level
    if (!l) continue
    const done = passedAt.get(e.id)
    const flying = !done && e.status === 'ACTIVE' && e.classSection.status === 'ACTIVE'
    if (!done && !flying) continue
    const key = `${l.id}|${done ? 'D' : 'F'}`
    if (seenLevels.has(key)) continue
    seenLevels.add(key)
    trips.push({ id: e.id, course: l.subject?.name ?? '', level: l.name, track: l.subject?.track?.name ?? null, color: colorOf(l.subject?.trackId, l.subject?.track?.color), status: done ? 'DONE' : 'FLYING', from: e.createdAt, to: done ?? null })
  }
  const gradIds = new Set(grads.map((g) => (g.remarks ?? '').slice('TRACK_GRADUATION:'.length)))
  const visas = new Map<string, BookData['visas'][number]>()
  for (const e of enrollments) {
    const sub = e.classSection.level?.subject
    if (!sub?.trackId || visas.has(sub.trackId)) continue
    visas.set(sub.trackId, { trackId: sub.trackId, name: sub.track?.name ?? '', color: colorOf(sub.trackId, sub.track?.color), since: e.createdAt, graduated: gradIds.has(sub.trackId) })
  }
  const age = st.dateOfBirth ? ageOn(st.dateOfBirth, new Date()) : null
  return {
    age: age != null && age > 0 && age < 40 ? age : null,
    placeEn: placeLabel(pl, false), placeAr: placeLabel(pl, true),
    school: st.schoolName?.trim() || null,
    firstSession: first?.attendanceDate ?? null,
    hours, projects, certificates: certs,
    tracks: [...visas.values()].filter((v) => v.graduated).map((v) => v.name),
    trips: trips.reverse(), visas: [...visas.values()],
    young: age != null && age > 0 && age <= settings.youngUntil,
  }
}

/** Keeps only the fields switched on for this surface (passport or share link). */
export function pickFields(b: BookData, fields: Record<FieldKey, FieldShow>, where: 'passport' | 'share') {
  const on = (k: FieldKey) => fields[k][where]
  return {
    age: on('age') ? b.age : null,
    placeEn: on('place') ? b.placeEn : '', placeAr: on('place') ? b.placeAr : '',
    school: on('school') ? b.school : null,
    firstSession: on('firstSession') ? b.firstSession : null,
    hours: on('hours') ? b.hours : null,
    projects: on('projects') ? b.projects : null,
    certificates: on('certificates') ? b.certificates : null,
    tracks: on('tracks') ? b.tracks : null,
    showJoined: on('joined'), showReg: on('reg'), showPhoto: on('photo'),
  }
}

// ───────────────────────── views ─────────────────────────

type Viewer = 'STUDENT' | 'PARENT' | 'TEACHER' | 'STAFF'

/** The cover / seal / signature settings every passport surface needs (no secrets in here). */
export const lookOf = (s: PassportSettings) => ({
  titleEn: s.coverTitleEn, titleAr: s.coverTitleAr, sealMode: s.sealMode, sealTop: s.sealTop, sealBottom: s.sealBottom,
  sealImage: s.sealMode === 'IMAGE' ? s.companyStampUrl : null, signature: s.signatureUrl, signatureName: s.signatureName,
})

/** The passport as one viewer may see it (families: no money, no phone; grades for family + staff only). */
export async function passportView(user: User, studentId: string) {
  const viewer = (await studentViewer(user, studentId)) as Viewer | null
  if (!viewer) return null
  await evaluateStamps(studentId).catch((e) => console.error('[PASSPORT_EVAL]', e))
  const [passport, student, stamps, available, certs, projects, settings] = await Promise.all([
    prisma.studentPassport.findUnique({ where: { studentId } }),
    prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true, lastName: true, fullNameAr: true, registrationNumber: true, profilePicture: true, admissionDate: true, idCardQRCode: true, campus: { select: { name: true } }, enrollments: { where: { status: 'ACTIVE' }, select: { classSection: { select: { level: { select: { subject: { select: { trackId: true } } } } } } }, take: 1 } } }),
    prisma.studentStamp.findMany({ where: { studentId }, orderBy: { awardedAt: 'asc' }, include: { stamp: true } }),
    prisma.passportStamp.findMany({ where: { active: true }, orderBy: [{ order: 'asc' }, { createdAt: 'asc' }] }),
    prisma.certificate.findMany({ where: { studentId, status: 'VALID', ...NOT_PAPER }, orderBy: { issuedDate: 'asc' }, select: { id: true, title: true, certificateNumber: true, issuedDate: true, isRevealed: true } }),
    prisma.assignmentSubmission.findMany({ where: { studentId, galleryStatus: 'APPROVED' }, orderBy: { galleryAt: 'desc' }, take: 12, select: { id: true, blockId: true, galleryAt: true } }),
    getPassportSettings(),
  ])
  if (!passport || !student) return null
  const family = viewer === 'STUDENT' || viewer === 'PARENT'
  const trackId = student.enrollments[0]?.classSection.level?.subject?.trackId ?? null
  const projectTitles = projects.length ? await prisma.curriculumBlock.findMany({ where: { id: { in: projects.map((p) => p.blockId) } }, select: { id: true, titleEn: true, titleAr: true } }) : []
  const unseen = family ? stamps.filter((s) => !s.seenAt).map((s) => s.id) : []
  if (viewer === 'STUDENT' && unseen.length) await prisma.studentStamp.updateMany({ where: { id: { in: unseen } }, data: { seenAt: new Date() } })
  const shares = viewer === 'PARENT' ? await prisma.passportShare.findMany({ where: { studentId, createdById: user.id, revokedAt: null, expiresAt: { gt: new Date() } }, orderBy: { createdAt: 'desc' } }) : []
  const prints = viewer === 'STAFF' || viewer === 'TEACHER' ? await prisma.passportPrint.findMany({ where: { studentId }, orderBy: { createdAt: 'desc' }, take: 20 }) : []
  const canManage = !family && (await canManageStudent(user, studentId))
  // owner 28/11: what is still to win (secret ones only as a count), the closest one, who gave each stamp, classmates for giving to many
  const takenIds = new Set(stamps.map((x) => x.stampId))
  const open = available.filter((x) => !x.secret)
  const locked = open.filter((x) => !takenIds.has(x.id)).map((x) => ({ id: x.id, nameEn: x.nameEn, nameAr: x.nameAr || x.nameEn, icon: x.icon, shape: x.shape, color: x.color, kind: x.kind, rule: x.rule, threshold: x.threshold }))
  const secretLeft = available.filter((x) => x.secret && !takenIds.has(x.id)).length
  const f = factsOf(studentId)
  const next = f ? nextStamp(locked.filter((x) => x.kind === 'AUTO'), f) : null
  const givers = await staffNames(stamps.map((x) => x.awardedById).filter((x): x is string => !!x))
  const classmates = canManage ? await classmatesFor(user, studentId) : []
  const book = await bookData(studentId, settings)
  const shown = book ? pickFields(book, settings.fields, 'passport') : null
  return {
    book: book && shown ? { ...shown, trips: book.trips, visas: book.visas, young: book.young } : null,
    look: lookOf(settings),
    edition: passportEdition(stamps.length, settings.stampsPerBook),
    locked, secretLeft, total: open.length + available.filter((x) => x.secret && takenIds.has(x.id)).length,
    next: next ? { id: next.id, nameEn: next.nameEn, nameAr: next.nameAr, icon: next.icon, have: next.have, need: next.need } : null,
    classmates,
    giverNames: Object.fromEntries(stamps.filter((x) => x.awardedById).map((x) => [x.id, givers.get(x.awardedById!) ?? ''])),
    viewer, canManage, canPrint: canManage && viewer === 'STAFF',
    passport: { number: passport.number, issuedAt: passport.issuedAt },
    student: {
      id: studentId, name: `${student.firstName} ${student.lastName}`.trim(), nameAr: student.fullNameAr, reg: student.registrationNumber,
      photo: shown && !shown.showPhoto ? null : student.profilePicture, joinedAt: student.admissionDate, campus: student.campus?.name ?? '', cardCode: student.idCardQRCode,
    },
    cover: (trackId && settings.trackColors[trackId]) || '#1e3a8a',
    stamps: stamps.map((s) => ({
      id: s.id, stampId: s.stampId, nameEn: s.stamp.nameEn, nameAr: s.stamp.nameAr || s.stamp.nameEn, icon: s.stamp.icon, shape: s.stamp.shape,
      color: s.color || s.stamp.color, label: s.label, awardedAt: s.awardedAt, source: s.source, note: s.note, isNew: unseen.includes(s.id),
    })),
    manualStamps: canManage ? available.filter((s) => s.kind === 'MANUAL' && canGive(s.givers, user.role)).map((s) => ({ id: s.id, nameEn: s.nameEn, nameAr: s.nameAr, icon: s.icon })) : [],
    certificates: certs.map((c) => ({ id: c.id, title: c.title, number: c.isRevealed || !family ? c.certificateNumber : null, issuedAt: c.issuedDate, revealed: c.isRevealed })),
    projects: projects.map((p) => { const t = projectTitles.find((x) => x.id === p.blockId); return { id: p.id, titleEn: t?.titleEn || 'Project', titleAr: t?.titleAr || t?.titleEn || 'مشروع', at: p.galleryAt } }),
    shares: shares.map((s) => ({ id: s.id, token: s.token, expiresAt: s.expiresAt, showProjects: s.showProjects, showPhoto: s.showPhoto, views: s.views })),
    prints: prints.map((p) => ({ kind: p.kind, copyNo: p.copyNo, price: p.price, at: p.createdAt })),
    shareDays: settings.shareDays, bookletPrice: settings.bookletPrice,
  }
}

/** owner 28/11: students of the same running group(s) this person may manage (to give one stamp to many). */
async function classmatesFor(user: User, studentId: string) {
  const groups = await prisma.studentEnrollment.findMany({ where: { studentId, status: 'ACTIVE' }, select: { classSectionId: true } })
  if (!groups.length) return []
  const rows = await prisma.studentEnrollment.findMany({
    where: { classSectionId: { in: groups.map((g) => g.classSectionId) }, status: 'ACTIVE' },
    select: { studentId: true, student: { select: { firstName: true, lastName: true } } }, take: 60,
  })
  const out: { id: string; name: string }[] = []
  for (const r of rows) {
    if (out.some((x) => x.id === r.studentId)) continue
    if (r.studentId !== studentId && !(await canManageStudent(user, r.studentId))) continue
    out.push({ id: r.studentId, name: `${r.student.firstName} ${r.student.lastName}`.trim() })
  }
  return out
}

async function myStudentIds(user: User): Promise<string[]> {
  if (user.role === 'STUDENT') return (await prisma.student.findMany({ where: { userId: user.id }, select: { id: true } })).map((x) => x.id)
  if (user.role === 'PARENT' || user.role === 'GUARDIAN') return (await prisma.student.findMany({ where: { OR: [{ guardians: { some: { userId: user.id } } }, { parents: { some: { userId: user.id } } }] }, select: { id: true } })).map((x) => x.id)
  return []
}

/** owner 28/11: stamps of the last 7 days for the person's own children (parent) or self (student) — home-page card. */
export async function recentFamilyStamps(user: User) {
  const ids = await myStudentIds(user)
  if (!ids.length) return []
  const rows = await prisma.studentStamp.findMany({
    where: { studentId: { in: ids }, awardedAt: { gte: new Date(Date.now() - 7 * DAY) } },
    orderBy: { awardedAt: 'desc' }, take: 12,
    include: { stamp: { select: { nameEn: true, nameAr: true, icon: true } } },
  })
  const names = new Map((await prisma.student.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.studentId))] } }, select: { id: true, firstName: true } })).map((x) => [x.id, x.firstName]))
  return rows.map((r) => ({ id: r.id, studentId: r.studentId, student: names.get(r.studentId) ?? '', nameEn: r.stamp.nameEn, nameAr: r.stamp.nameAr || r.stamp.nameEn, icon: r.stamp.icon, awardedAt: r.awardedAt }))
}

// ───────────────────────── share links (parent only) ─────────────────────────

export async function createShare(user: User, studentId: string, opts: { showProjects: boolean; showPhoto: boolean; showSkills?: boolean; days?: number }): Promise<Outcome<{ token: string; expiresAt: Date }>> {
  if ((await studentViewer(user, studentId)) !== 'PARENT') return fail('FORBIDDEN', 'Only the parent can share the passport')
  await ensurePassport(studentId)
  const live = await prisma.passportShare.count({ where: { studentId, revokedAt: null, expiresAt: { gt: new Date() } } })
  if (live >= 10) return fail('LIMIT', 'Too many open links — remove one first')
  const settings = await getPassportSettings()
  const token = randomBytes(24).toString('base64url')
  const expiresAt = shareExpiry(new Date(), opts.days ?? settings.shareDays)
  await prisma.passportShare.create({ data: { studentId, token, showProjects: !!opts.showProjects, showPhoto: !!opts.showPhoto, showSkills: !!opts.showSkills, createdById: user.id, expiresAt } })
  return { ok: true, value: { token, expiresAt } }
}

export async function revokeShare(user: User, shareId: string): Promise<Outcome> {
  const s = await prisma.passportShare.findUnique({ where: { id: shareId } })
  if (!s || s.createdById !== user.id) return fail('NOT_FOUND', 'Link not found')
  await prisma.passportShare.update({ where: { id: shareId }, data: { revokedAt: new Date() } })
  return { ok: true }
}

/** Public page of a share link: identity, stamps, certificates (+ projects / photo when the parent chose). */
export async function publicShare(token: string) {
  const s = await prisma.passportShare.findUnique({ where: { token } })
  if (!s || s.revokedAt || s.expiresAt < new Date()) return null
  await prisma.passportShare.update({ where: { id: s.id }, data: { views: { increment: 1 } } })
  const [passport, student, stamps, certs, projects] = await Promise.all([
    prisma.studentPassport.findUnique({ where: { studentId: s.studentId } }),
    prisma.student.findUnique({ where: { id: s.studentId }, select: { firstName: true, lastName: true, profilePicture: true, admissionDate: true, campus: { select: { name: true } } } }),
    prisma.studentStamp.findMany({ where: { studentId: s.studentId }, orderBy: { awardedAt: 'asc' }, include: { stamp: true } }),
    prisma.certificate.findMany({ where: { studentId: s.studentId, status: 'VALID', isRevealed: true, ...NOT_PAPER }, select: { title: true, certificateNumber: true, issuedDate: true } }),
    s.showProjects ? prisma.assignmentSubmission.findMany({ where: { studentId: s.studentId, galleryStatus: 'APPROVED' }, take: 12, select: { blockId: true } }) : Promise.resolve([]),
  ])
  if (!passport || !student) return null
  const titles = projects.length ? await prisma.curriculumBlock.findMany({ where: { id: { in: projects.map((p) => p.blockId) } }, select: { titleEn: true, titleAr: true } }) : []
  // P2: the parent may add the skills chart (per course)
  let skills: { course: string; scores: { nameEn: string; nameAr: string; percent: number | null }[] }[] | null = null
  if (s.showSkills) {
    skills = []
    const groups = await prisma.studentEnrollment.findMany({ where: { studentId: s.studentId }, select: { classSectionId: true, classSection: { select: { level: { select: { subjectId: true, subject: { select: { name: true } } } } } } } })
    const byCourse = new Map<string, { name: string; ids: string[] }>()
    for (const g of groups) { const sub = g.classSection.level?.subjectId; if (!sub) continue; const x = byCourse.get(sub) ?? { name: g.classSection.level?.subject?.name ?? '', ids: [] }; x.ids.push(g.classSectionId); byCourse.set(sub, x) }
    for (const [subjectId, x] of byCourse) {
      const sk = await studentSkills(s.studentId, x.ids, subjectId).catch(() => null)
      const measured = (sk?.scores ?? []).filter((k) => k.percent != null)
      if (measured.length) skills.push({ course: x.name, scores: measured.map((k) => ({ nameEn: k.nameEn, nameAr: k.nameAr, percent: k.percent })) })
    }
  }
  // owner 28/11 (S49): only the data fields switched on for the share link
  const settings = await getPassportSettings()
  const book = await bookData(s.studentId, settings)
  const shown = book ? pickFields(book, settings.fields, 'share') : null
  return {
    skills,
    book: shown, look: lookOf(settings), visas: book?.visas ?? [], edition: passportEdition(stamps.length, settings.stampsPerBook),
    number: passport.number, name: `${student.firstName} ${student.lastName}`.trim(), campus: shown?.placeAr || student.campus?.name || '', joinedAt: shown && !shown.showJoined ? null : student.admissionDate,
    photo: s.showPhoto && settings.fields.photo.share ? student.profilePicture : null, expiresAt: s.expiresAt,
    stamps: stamps.map((x) => ({ nameEn: x.stamp.nameEn, nameAr: x.stamp.nameAr || x.stamp.nameEn, icon: x.stamp.icon, shape: x.stamp.shape, color: x.color || x.stamp.color, label: x.label, awardedAt: x.awardedAt })),
    certificates: certs.map((c) => ({ title: c.title, number: c.certificateNumber, issuedAt: c.issuedDate })),
    projects: s.showProjects ? titles.map((t) => ({ titleEn: t.titleEn || 'Project', titleAr: t.titleAr || t.titleEn || 'مشروع' })) : null,
  }
}

// ───────────────────────── printing (staff only) ─────────────────────────

export const PRINT_KINDS = ['BOOKLET', 'PASSPORT_PDF', 'TRANSCRIPT'] as const

export async function logPrint(user: User, studentId: string, kind: (typeof PRINT_KINDS)[number]): Promise<Outcome<{ copyNo: number; price: number | null }>> {
  if (user.role === 'TEACHER' || !(await canManageStudent(user, studentId))) return fail('FORBIDDEN', 'Only branch staff print the passport')
  await ensurePassport(studentId)
  const copyNo = (await prisma.passportPrint.count({ where: { studentId, kind } })) + 1
  const price = kind === 'BOOKLET' ? (await getPassportSettings()).bookletPrice : null
  await prisma.passportPrint.create({ data: { studentId, kind, copyNo, price, printedById: user.id } })
  return { ok: true, value: { copyNo, price } }
}

/** Data for the printable booklet / passport / transcript (staff only). */
export async function printData(user: User, studentId: string) {
  if (user.role === 'TEACHER' || !(await canManageStudent(user, studentId))) return null
  const view = await passportView(user, studentId)
  if (!view) return null
  const results = await prisma.studentLevelResult.findMany({
    where: { studentEnrollment: { studentId }, passed: { not: null } },
    orderBy: { updatedAt: 'asc' },
    select: { finalScore: true, passed: true, updatedAt: true, subject: { select: { name: true } }, studentEnrollment: { select: { classSection: { select: { level: { select: { name: true } } } } } } },
  })
  const settings = await getPassportSettings()
  return {
    ...view,
    transcript: results.map((r) => ({ course: r.subject?.name ?? '', level: r.studentEnrollment.classSection.level?.name ?? '', finalScore: r.finalScore, passed: r.passed, date: r.updatedAt })),
    companyStamp: settings.companyStampUrl, signature: settings.signatureUrl, signatureName: settings.signatureName,
  }
}
