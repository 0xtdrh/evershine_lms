/**
 * S2478–S2487 (owner 24/12) — session marks + the child's face. Server side. Rules: ./rules.ts.
 * Who writes: the group's instructor (also a partner's own instructor, and a substitute on that day) + managers
 * (canManageGroupLessons — secretaries do not mark). Who reads: staff who see the group.
 * The marks come from the curriculum session of that held session (its number, like the session reports).
 */
import { prisma } from '@/lib/prisma'
import { canSeeGroup } from '@/lib/places/server'
import { occurrencesFor } from '@/lib/groups/occurrences'
import { canManageGroupLessons, groupLessons } from '@/lib/lms/engine'
import { notifyFamilies } from '@/lib/notifications/events'
import { cleanFace, cleanTicks, isSessionStar, parentLine, readMarks, starStreak, STREAK_FOR_BIG_STAR, focusKeys, type SessionMark } from './rules'

type User = { id: string; role: string; campusId?: string | null }
export interface Outcome<T = undefined> { ok: boolean; code?: string; message?: string; value?: T }
const fail = (code: string, message: string) => ({ ok: false as const, code, message })
const dateOnly = (s: string) => new Date(`${s}T00:00:00.000Z`)
const DAY_RE = /^\d{4}-\d{2}-\d{2}$/

/** The curriculum session of one held session of the group (null = the group has no curriculum / no number). */
export async function sessionOf(groupId: string, date: string): Promise<{ sessionNumber: number | null; curriculumSessionId: string | null; titleAr: string; titleEn: string; marks: SessionMark[] }> {
  const none = { sessionNumber: null, curriculumSessionId: null, titleAr: '', titleEn: '', marks: [] as SessionMark[] }
  const occ = (await occurrencesFor({ groupIds: [groupId] }, date, date).catch(() => []))[0]
  const sessionNumber = occ?.occurrences.find((x) => x.date === date)?.sessionNumber ?? null
  if (!sessionNumber) return none
  const gl = await groupLessons(groupId).catch(() => null)
  const cs = gl?.sessions.find((x) => x.number === gl.range.from - 1 + sessionNumber)
  if (!cs) return { ...none, sessionNumber }
  const row = await prisma.curriculumSession.findUnique({ where: { id: cs.id }, select: { id: true, titleAr: true, titleEn: true, marks: true } })
  return { sessionNumber, curriculumSessionId: row?.id ?? null, titleAr: row?.titleAr ?? '', titleEn: row?.titleEn ?? '', marks: readMarks(row?.marks) }
}

/** The marks screen of one held session: the session's marks + each child in the attendance with ticks / face. */
export async function marksScreen(user: User, groupId: string, date: string) {
  if (!DAY_RE.test(date)) return fail('INVALID', 'Pick a day · اختار يوم') as Outcome<never>
  const canEdit = await canManageGroupLessons(user, groupId)
  if (!canEdit && !(await canSeeGroup(user, groupId))) return fail('FORBIDDEN', 'Not your group · مش جروبك') as Outcome<never>
  const s = await sessionOf(groupId, date)
  const att = await prisma.enrollmentAttendanceRecord.findMany({
    where: { attendanceDate: dateOnly(date), studentEnrollment: { classSectionId: groupId } },
    select: { status: true, studentEnrollment: { select: { studentId: true, student: { select: { firstName: true, lastName: true } } } } },
  })
  const rows = await prisma.sessionMarkEntry.findMany({ where: { classSectionId: groupId, sessionDate: dateOnly(date) } })
  // S2485: marks left empty twice in a row (the two sessions before this one), per child — the teacher focuses on them
  const ids = att.map((a) => a.studentEnrollment.studentId)
  const before = ids.length ? await prisma.sessionMarkEntry.findMany({ where: { classSectionId: groupId, studentId: { in: ids }, sessionDate: { lt: dateOnly(date) } }, orderBy: { sessionDate: 'desc' }, take: ids.length * 2 + 10 }) : []
  const children = att
    .map((a) => {
      const id = a.studentEnrollment.studentId
      const r = rows.find((x) => x.studentId === id)
      const mine = before.filter((x) => x.studentId === id).slice(0, 2).map((x) => ({ ticks: (x.ticks as string[] | null) ?? [], marks: readMarks(x.marks) }))
      const focus = focusKeys(mine).map((k) => mine[0].marks.find((m) => m.key === k)).filter(Boolean) as SessionMark[]
      return {
        studentId: id, name: `${a.studentEnrollment.student.firstName} ${a.studentEnrollment.student.lastName}`.trim(),
        attendance: a.status, absent: a.status === 'ABSENT' || a.status === 'EXCUSED',
        ticks: (r?.ticks as string[] | null) ?? [], face: r?.face ?? null, saved: !!r,
        focus: focus.map((m) => ({ key: m.key, ar: m.ar, en: m.en })),
      }
    })
    .sort((x, y) => x.name.localeCompare(y.name))
  return { ok: true as const, value: { ...s, canEdit, children } }
}

/** Saves the marks of a session for several children at once (absent children are skipped). */
export async function saveMarks(user: User, groupId: string, date: string, entries: { studentId: string; ticks?: unknown; face?: unknown }[]): Promise<Outcome<{ saved: number; stars: number }>> {
  if (!DAY_RE.test(date)) return fail('INVALID', 'Pick a day · اختار يوم')
  if (!(await canManageGroupLessons(user, groupId))) return fail('FORBIDDEN', 'Only the group’s instructor or a manager marks the session · المدرّس بتاع الجروب أو المدير بس اللي بيسجّل')
  if (date > new Date(Date.now() + 2 * 3_600_000).toISOString().slice(0, 10)) return fail('INVALID', 'A future session cannot be marked · مينفعش تسجّل حصة لسه ماجتش')
  const s = await sessionOf(groupId, date)
  const att = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: dateOnly(date), studentEnrollment: { classSectionId: groupId } }, select: { status: true, studentEnrollment: { select: { studentId: true } } } })
  const present = new Set(att.filter((a) => a.status !== 'ABSENT' && a.status !== 'EXCUSED').map((a) => a.studentEnrollment.studentId))
  if (!att.length) return fail('CONFLICT', 'Record the attendance first · سجّل الحضور الأول')
  let saved = 0, stars = 0
  for (const e of entries.slice(0, 60)) {
    if (!present.has(e.studentId)) continue
    const ticks = cleanTicks(e.ticks, s.marks)
    const face = cleanFace(e.face)
    const data = { sessionNumber: s.sessionNumber, curriculumSessionId: s.curriculumSessionId, ticks, marks: s.marks as unknown as object, face, markedById: user.id }
    await prisma.sessionMarkEntry.upsert({
      where: { classSectionId_studentId_sessionDate: { classSectionId: groupId, studentId: e.studentId, sessionDate: dateOnly(date) } },
      create: { classSectionId: groupId, studentId: e.studentId, sessionDate: dateOnly(date), ...data },
      update: data,
    })
    saved++
    if (isSessionStar(ticks, s.marks) && (await giveSessionStars(groupId, e.studentId, date))) stars++
  }
  return { ok: true, value: { saved, stars } }
}

// ───────────────────────── S2481: passport stamps ─────────────────────────
const STAMPS = {
  ONE: { code: 'SESSION_STAR', nameEn: 'Star of the session', nameAr: 'نجم الحصة', icon: '🌟', color: '#f59e0b' },
  FOUR: { code: 'SESSION_STAR_4', nameEn: 'Four stars in a row', nameAr: '4 نجوم ورا بعض', icon: '🏅', color: '#8b5cf6' },
}
async function stampId(k: keyof typeof STAMPS) {
  const d = STAMPS[k]
  const s = await prisma.passportStamp.findFirst({ where: { code: d.code }, select: { id: true } })
  if (s) return s.id
  try {
    return (await prisma.passportStamp.create({ data: { code: d.code, nameEn: d.nameEn, nameAr: d.nameAr, kind: 'MANUAL', shape: 'STAR', color: d.color, icon: d.icon, repeatable: true } })).id
  } catch { return (await prisma.passportStamp.findFirst({ where: { code: d.code }, select: { id: true } }))?.id ?? null }
}
async function give(k: keyof typeof STAMPS, studentId: string, refKey: string) {
  const id = await stampId(k)
  if (!id) return false
  if (await prisma.studentStamp.findFirst({ where: { stampId: id, studentId, refKey }, select: { id: true } })) return false
  try { await prisma.studentStamp.create({ data: { stampId: id, studentId, refKey, source: 'AUTO' } }); return true } catch { return false }
}
/** «Star of the session» once per child per session; «4 in a row» when the last 4 sessions of the group were stars. */
async function giveSessionStars(groupId: string, studentId: string, date: string) {
  try {
    const got = await give('ONE', studentId, `SM:${groupId}:${date}`)
    const last = await prisma.sessionMarkEntry.findMany({ where: { classSectionId: groupId, studentId, sessionDate: { lte: dateOnly(date) } }, orderBy: { sessionDate: 'desc' }, take: STREAK_FOR_BIG_STAR, select: { ticks: true, marks: true } })
    const streak = starStreak(last.map((r) => isSessionStar((r.ticks as string[] | null) ?? [], readMarks(r.marks))))
    if (streak >= STREAK_FOR_BIG_STAR) await give('FOUR', studentId, `SM4:${groupId}:${date}`)
    return got
  } catch (e) { console.warn('[SESSION_STAR]', e); return false }
}

// ───────────────────────── S2483: the parent's line ─────────────────────────
/** One line per child with what the child did (never the empty marks, never the face). Called by «send to the families». */
export async function tellFamilies(user: User, groupId: string, date: string): Promise<Outcome<{ told: number }>> {
  if (!(await canManageGroupLessons(user, groupId))) return fail('FORBIDDEN', 'Not your group · مش جروبك')
  const rows = await prisma.sessionMarkEntry.findMany({ where: { classSectionId: groupId, sessionDate: dateOnly(date) } })
  let told = 0
  for (const r of rows) {
    const marks = readMarks(r.marks), ticks = (r.ticks as string[] | null) ?? []
    const en = parentLine(ticks, marks, false), ar = parentLine(ticks, marks, true)
    if (!ar) continue
    try {
      told += (await notifyFamilies([r.studentId], 'SESSION_MARKS', (st) => ({ title: `${st.firstName} in today’s session`, titleAr: `${st.firstName} في حصة النهارده`, message: en, messageAr: ar, relatedId: r.studentId }))) ? 1 : 0
    } catch (e) { console.warn('[SESSION_MARKS_TELL]', e) }
  }
  return { ok: true, value: { told } }
}

// ───────────────────────── S2486 / S2487: follow-up for the daily automatic tasks ─────────────────────────
/** Children whose face was 😕 in their last 3 marked sessions (last 30 days) → the branch secretary calls the family. */
export async function sadChildren(): Promise<{ studentId: string; name: string; campusId: string | null; ref: string }[]> {
  try {
    const { sadInARow } = await import('./rules')
    const since = new Date(Date.now() - 30 * 86_400_000)
    const rows = await prisma.sessionMarkEntry.findMany({ where: { sessionDate: { gte: since } }, orderBy: { sessionDate: 'desc' }, select: { studentId: true, face: true, sessionDate: true } })
    const by = new Map<string, { face: string | null; d: Date }[]>()
    for (const r of rows) { const a = by.get(r.studentId) ?? []; a.push({ face: r.face, d: r.sessionDate }); by.set(r.studentId, a) }
    const hits = [...by.entries()].filter(([, a]) => sadInARow(a.map((x) => x.face)))
    if (!hits.length) return []
    const st = await prisma.student.findMany({ where: { id: { in: hits.map(([id]) => id) } }, select: { id: true, firstName: true, lastName: true, campusId: true } })
    return hits.map(([id, a]) => { const s = st.find((x) => x.id === id); return { studentId: id, name: s ? `${s.firstName} ${s.lastName}`.trim() : '—', campusId: s?.campusId ?? null, ref: `${id}:${a[0].d.toISOString().slice(0, 10)}` } })
  } catch (e) { console.warn('[CHILD_SAD]', e); return [] }
}

/** Curriculum sessions most children did not like (last 60 days, over every group that gave them) → review the session. */
export async function dislikedSessions(): Promise<{ sessionId: string; title: string; ref: string }[]> {
  try {
    const { sessionDisliked } = await import('./rules')
    const since = new Date(Date.now() - 60 * 86_400_000)
    const rows = await prisma.sessionMarkEntry.findMany({ where: { sessionDate: { gte: since }, curriculumSessionId: { not: null } }, select: { curriculumSessionId: true, face: true } })
    const by = new Map<string, (string | null)[]>()
    for (const r of rows) { const a = by.get(r.curriculumSessionId!) ?? []; a.push(r.face); by.set(r.curriculumSessionId!, a) }
    const ids = [...by.entries()].filter(([, f]) => sessionDisliked(f)).map(([id]) => id)
    if (!ids.length) return []
    const ss = await prisma.curriculumSession.findMany({ where: { id: { in: ids } }, select: { id: true, number: true, titleAr: true, titleEn: true } })
    return ss.map((s) => ({ sessionId: s.id, title: `${s.number}. ${s.titleAr || s.titleEn}`, ref: s.id }))
  } catch (e) { console.warn('[SESSION_DISLIKED]', e); return [] }
}
