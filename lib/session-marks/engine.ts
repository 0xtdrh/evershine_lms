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
import { arDay, cairoMidnight, cairoToday } from '@/lib/dates/cairo'
import { cleanFace, cleanTicks, facesShare, isSessionStar, parentLine, readMarks, starStreak, STREAK_FOR_BIG_STAR, focusKeys, type SessionMark } from './rules'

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
  const asOf = new Date().toISOString() // before the rows are read: a save after this moment was not seen by this screen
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
  return { ok: true as const, value: { ...s, canEdit, asOf, children } }
}

/**
 * Saves the marks of a session for several children at once (absent children are skipped).
 * `seen` (S2656) = a copy that waited on a phone without internet, and the moment that phone last read the marks: a child somebody
 * ELSE marked after it keeps the newer marks (counted in `newer`). His own row is his to change: it may be this same save, whose answer
 * was lost on the way. Without `seen` the last save wins, as on any screen.
 */
export async function saveMarks(user: User, groupId: string, date: string, entries: { studentId: string; ticks?: unknown; face?: unknown }[], seen?: string): Promise<Outcome<{ saved: number; stars: number; newer: number; asOf: string }>> {
  if (!DAY_RE.test(date)) return fail('INVALID', 'Pick a day · اختار يوم')
  if (!(await canManageGroupLessons(user, groupId))) return fail('FORBIDDEN', 'Only the group’s instructor or a manager marks the session · المدرّس بتاع الجروب أو المدير بس اللي بيسجّل')
  if (date > cairoToday()) return fail('INVALID', 'A future session cannot be marked · مينفعش تسجّل حصة لسه ماجتش')
  const s = await sessionOf(groupId, date)
  const att = await prisma.enrollmentAttendanceRecord.findMany({ where: { attendanceDate: dateOnly(date), studentEnrollment: { classSectionId: groupId } }, select: { status: true, studentEnrollment: { select: { studentId: true } } } })
  const present = new Set(att.filter((a) => a.status !== 'ABSENT' && a.status !== 'EXCUSED').map((a) => a.studentEnrollment.studentId))
  if (!att.length) return fail('CONFLICT', 'Record the attendance first · سجّل الحضور الأول')
  const until = seen === undefined ? null : new Date(seen)
  // the server's own time: never in the future, never outside the years the database knows
  if (until && !(until.getTime() >= 0 && until.getTime() <= Date.now() + 60_000)) return fail('INVALID', 'Reload the page · حدّث الصفحة')
  let saved = 0, stars = 0, newer = 0
  for (const e of entries.slice(0, 60)) {
    if (!present.has(e.studentId)) continue
    const ticks = cleanTicks(e.ticks, s.marks)
    const face = cleanFace(e.face)
    const data = { sessionNumber: s.sessionNumber, curriculumSessionId: s.curriculumSessionId, ticks, marks: s.marks as unknown as object, face, markedById: user.id }
    const child = { classSectionId: groupId, studentId: e.studentId, sessionDate: dateOnly(date) }
    const change = () => prisma.sessionMarkEntry.updateMany({ where: { ...child, ...(until && { OR: [{ updatedAt: { lte: until } }, { markedById: user.id }] }) }, data })
    if (!(await change()).count) try { await prisma.sessionMarkEntry.create({ data: { ...child, ...data } }) } catch (err) {
      if ((err as { code?: string }).code !== 'P2002') throw err
      // the row is there: saved a moment ago (his own second press, or a save without `seen`: the last one wins), or somebody else's newer marks
      if (!(await change()).count) { newer++; continue }
    }
    saved++
    if (isSessionStar(ticks, s.marks) && (await giveSessionStars(groupId, e.studentId, date))) stars++
  }
  return { ok: true, value: { saved, stars, newer, asOf: new Date().toISOString() } }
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
export async function tellFamilies(user: User, groupId: string, date: string): Promise<Outcome<{ told: number; already: number }>> {
  if (!(await canManageGroupLessons(user, groupId))) return fail('FORBIDDEN', 'Not your group · مش جروبك')
  const rows = await prisma.sessionMarkEntry.findMany({ where: { classSectionId: groupId, sessionDate: dateOnly(date) } })
  const today = date === cairoToday()
  const enDay = new Date(`${date}T12:00:00Z`).toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'UTC' })
  // a second press (or a press on another day) never repeats the same news to the same family
  const before = await prisma.notification.findMany({ where: { type: 'SESSION_MARKS', relatedId: { in: rows.map((r) => r.studentId) }, createdAt: { gte: cairoMidnight(date) } }, select: { relatedId: true, message: true, createdAt: true } })
  let told = 0, already = 0
  for (const r of rows) {
    const marks = readMarks(r.marks), ticks = (r.ticks as string[] | null) ?? []
    const asToday = parentLine(ticks, marks, false), asDay = parentLine(ticks, marks, false, enDay)
    const en = today ? asToday : asDay, ar = parentLine(ticks, marks, true, today ? undefined : arDay(date))
    if (!ar) continue
    const same = (sent: string, text: string) => sent === text || (sent.endsWith('…') && text.startsWith(sent.slice(0, -1)))
    if (before.some((n) => n.relatedId === r.studentId && (same(n.message, asDay) || (cairoToday(n.createdAt) === date && same(n.message, asToday))))) { already++; continue }
    try {
      told += (await notifyFamilies([r.studentId], 'SESSION_MARKS', (st) => ({ title: today ? `${st.firstName} in today’s session` : `${st.firstName} in the session of ${enDay}`, titleAr: `${st.firstName} في حصة ${today ? 'النهارده' : arDay(date)}`, message: en, messageAr: ar, relatedId: r.studentId }))) ? 1 : 0
    } catch (e) { console.warn('[SESSION_MARKS_TELL]', e) }
  }
  return { ok: true, value: { told, already } }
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

// ───────────────────────── S2482 / S2484: reports ─────────────────────────
/** What the child learned to do alone in these groups (monthly / level report): share of marks + the marks done (≤ 12, newest first). */
export async function marksSummary(studentId: string, groupIds: string[]): Promise<{ done: number; total: number; pct: number | null; learned: { ar: string; en: string }[] } | null> {
  try {
    if (!groupIds.length) return null
    const { marksShare } = await import('./rules')
    const rows = await prisma.sessionMarkEntry.findMany({ where: { studentId, classSectionId: { in: groupIds } }, orderBy: { sessionDate: 'desc' }, select: { ticks: true, marks: true } })
    const list = rows.map((r) => ({ ticks: (r.ticks as string[] | null) ?? [], marks: readMarks(r.marks) }))
    const share = marksShare(list)
    if (!share.total) return null
    const seen = new Set<string>(); const learned: { ar: string; en: string }[] = []
    for (const r of list) for (const m of r.marks) if (r.ticks.includes(m.key) && !seen.has(m.key) && learned.length < 12) { seen.add(m.key); learned.push({ ar: m.ar, en: m.en }) }
    return { ...share, learned }
  } catch (e) { console.warn('[MARKS_SUMMARY]', e); return null }
}

// ───────────────────────── S2488 / S2489 / S2490: partners + instructors ─────────────────────────
/** What the children of some places learned in a period: each mark done alone with how many children (no names), + the children's 😀 share
 *  (from 3 faces). Used by the partner's month / term report (S2488) and the partners board (S2489). */
export async function placeMarks(where: { campusIds?: string[]; groupIds?: string[] | null }, from: Date, to: Date): Promise<{ learned: { ar: string; en: string; children: number }[]; faces: number; happyPct: number | null; sadPct: number | null }> {
  const none = { learned: [], faces: 0, happyPct: null, sadPct: null }
  try {
    const groups = where.groupIds ?? (where.campusIds?.length ? (await prisma.classSection.findMany({ where: { campusId: { in: where.campusIds } }, select: { id: true } })).map((g) => g.id) : [])
    if (!groups.length) return none
    const rows = await prisma.sessionMarkEntry.findMany({ where: { classSectionId: { in: groups }, sessionDate: { gte: from, lte: to } }, select: { studentId: true, ticks: true, marks: true, face: true } })
    const by = new Map<string, { ar: string; en: string; kids: Set<string> }>()
    for (const r of rows) {
      const ticks = (r.ticks as string[] | null) ?? []
      for (const m of readMarks(r.marks)) if (ticks.includes(m.key)) { const x = by.get(m.key) ?? { ar: m.ar, en: m.en, kids: new Set<string>() }; x.kids.add(r.studentId); by.set(m.key, x) }
    }
    const faces = rows.filter((r) => r.face)
    return { learned: [...by.values()].map((x) => ({ ar: x.ar, en: x.en, children: x.kids.size })).sort((a, b) => b.children - a.children).slice(0, 8), faces: faces.length, happyPct: facesShare(faces, 'HAPPY'), sadPct: facesShare(faces, 'SAD') }
  } catch (e) { console.warn('[PLACE_MARKS]', e); return none }
}

/** S2490: per instructor, the share of marks his children did alone in a period (management only). */
export async function teacherMarks(teacherIds: string[], from: Date, to: Date): Promise<Map<string, { pct: number | null; marks: number }>> {
  const out = new Map<string, { pct: number | null; marks: number }>()
  try {
    if (!teacherIds.length) return out
    const { marksShare } = await import('./rules')
    const offers = await prisma.subjectOffering.findMany({ where: { teacherId: { in: teacherIds } }, select: { teacherId: true, classSectionId: true } })
    const rows = await prisma.sessionMarkEntry.findMany({ where: { classSectionId: { in: [...new Set(offers.map((o) => o.classSectionId))] }, sessionDate: { gte: from, lte: to } }, select: { classSectionId: true, ticks: true, marks: true } })
    for (const t of teacherIds) {
      const mine = new Set(offers.filter((o) => o.teacherId === t).map((o) => o.classSectionId))
      const s = marksShare(rows.filter((r) => mine.has(r.classSectionId)).map((r) => ({ ticks: (r.ticks as string[] | null) ?? [], marks: readMarks(r.marks) })))
      if (s.total) out.set(t, { pct: s.pct, marks: s.total })
    }
  } catch (e) { console.warn('[TEACHER_MARKS]', e) }
  return out
}
