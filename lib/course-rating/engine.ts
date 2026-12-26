/** S2772 course ratings — server only. Low = a complaint opens by itself; good = shown on the course page after the team AND the family agree. */
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { ageOn } from '@/lib/dates/cairo'
import { cairoYmd } from '@/lib/dates/cairo'
import { cyclesInLevel, sessionsPerCycle } from '@/lib/groups/cycle-rules'
import { studentWhere, loadPlaces } from '@/lib/places/server'
import { progressOf } from '@/lib/recorded/engine'
import { notifyUsers } from '@/lib/notifications/events'
import { average, canAsk, isLow, isPublic, publicTextProblem, stageDue, type Stage } from './rules'

type User = { id: string; role: string; campusId?: string | null }
type Out<T = object> = { ok: true; value: T } | { ok: false; code: string; message: string; status: number }
const no = (code: string, en: string, ar: string, status = 400): Out<never> => ({ ok: false, code, message: `${en} · ${ar}`, status })

/** the courses this child may be asked about now */
export async function dueRatings(studentId: string) {
  const since = new Date(Date.now() - 30 * 86_400_000)
  const rows = await prisma.studentEnrollment.findMany({
    where: { studentId, status: { notIn: ['AWAITING_PAYMENT', 'WITHDRAWN'] as never[] }, classSection: { levelId: { not: null }, OR: [{ status: 'ACTIVE' }, { status: 'COMPLETED', completedAt: { gte: since } }] } },
    select: { id: true, classSection: { select: { id: true, kind: true, campusId: true, className: true, sectionName: true, currentCycleNumber: true, cycleSessions: true, startDate: true, level: { select: { id: true, name: true, numberOfSessions: true, numberOfMonths: true, pricingType: true, subject: { select: { name: true } } } } } } },
  })
  const old = rows.length ? await prisma.courseRating.findMany({ where: { studentId }, select: { levelId: true, stage: true } }) : []
  const out: { classSectionId: string; levelId: string; campusId: string | null; stage: Stage; course: string; level: string }[] = []
  for (const r of rows) {
    const g = r.classSection, l = g.level!, recorded = g.kind === 'RECORDED'
    let done = 0, total = 0
    if (recorded) { const p = await progressOf(studentId, g.id); done = p?.done ?? 0; total = p?.total ?? 0 } else {
      const per = sessionsPerCycle(l, g.cycleSessions)
      total = per * cyclesInLevel(l)
      const came = await prisma.enrollmentAttendanceRecord.count({ where: { studentEnrollmentId: r.id, status: { in: ['PRESENT', 'LATE'] } } })
      if (!came) continue // he did not come to this group yet
      done = (g.currentCycleNumber - 1) * per + (await prisma.enrollmentAttendanceRecord.findMany({ where: { studentEnrollment: { classSectionId: g.id } }, select: { attendanceDate: true }, distinct: ['attendanceDate'] })).length
    }
    const stage = stageDue({ recorded, done, total, rated: old.filter((o) => o.levelId === l.id).map((o) => o.stage as Stage) })
    if (stage && !out.some((o) => o.levelId === l.id)) out.push({ classSectionId: g.id, levelId: l.id, campusId: g.campusId, stage, course: l.subject?.name ?? `${g.className} ${g.sectionName}`, level: l.name })
  }
  return out
}
/** «may we show your words?» — what the team asked this family */
export const askedFamily = (studentId: string) => prisma.courseRating.findMany({ where: { studentId, publicState: 'ASKED', familyOk: null }, select: { id: true, stars: true, publicText: true }, orderBy: { decidedAt: 'asc' } })

export async function rateCourse(i: { studentId: string; classSectionId: string; stars: number; comment?: string | null; userId: string; byRole: 'PARENT' | 'STUDENT' }): Promise<Out> {
  const d = (await dueRatings(i.studentId)).find((x) => x.classSectionId === i.classSectionId)
  if (!d) return no('NOT_DUE', 'This course is not waiting for a rating', 'الكورس ده مش مستني تقييم دلوقتي', 409)
  const comment = i.comment?.trim().slice(0, 600) || null
  let id: string
  try { id = (await prisma.courseRating.create({ data: { studentId: i.studentId, classSectionId: i.classSectionId, levelId: d.levelId, campusId: d.campusId, stage: d.stage, stars: i.stars, comment, byUserId: i.userId, byRole: i.byRole } })).id }
  catch (e) { if ((e as { code?: string }).code === 'P2002') return no('DONE', 'Already rated', 'اتقيّم قبل كده', 409); throw e }
  if (isLow(i.stars)) {
    const [{ createComplaint }, s, u] = await Promise.all([import('@/lib/complaints/engine'), prisma.student.findUnique({ where: { id: i.studentId }, select: { firstName: true, lastName: true } }), prisma.user.findUnique({ where: { id: i.userId }, select: { displayName: true, guardian: { select: { firstName: true, lastName: true } } } })])
    const child = `${s?.firstName ?? ''} ${s?.lastName ?? ''}`.trim()
    const c = await createComplaint({ senderUserId: i.userId, senderName: u?.guardian ? `${u.guardian.firstName} ${u.guardian.lastName}`.trim() : u?.displayName ?? child, senderRole: i.byRole, kind: 'COMPLAINT', topic: 'OTHER', body: `تقييم قليل لكورس ${d.course} — ${d.level}: ${i.stars}/5${comment ? ` — «${comment}»` : ''} · Low course rating`, studentId: i.studentId, classSectionId: i.classSectionId, source: 'AUTO_RATING' }).catch(() => null)
    const complaintId = (c as { id?: string; complaint?: { id: string } } | null)?.id ?? (c as { complaint?: { id: string } } | null)?.complaint?.id ?? null
    if (complaintId) await prisma.courseRating.update({ where: { id }, data: { complaintId } })
  }
  return { ok: true, value: { id } }
}

// ── the team ──
export async function ratingBoard(user: User, days: number) {
  const p = await loadPlaces(user)
  const rows = await prisma.courseRating.findMany({ where: { createdAt: { gte: new Date(Date.now() - Math.min(Math.max(days, 7), 730) * 86_400_000) } }, orderBy: { createdAt: 'desc' }, take: 2000 })
  const kids = await prisma.student.findMany({ where: { AND: [studentWhere(p), { id: { in: [...new Set(rows.map((r) => r.studentId))] } }] }, select: { id: true, firstName: true, lastName: true } })
  const levels = await prisma.level.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.levelId))] } }, select: { id: true, name: true, subject: { select: { name: true } } } })
  const mine = rows.filter((r) => kids.some((k) => k.id === r.studentId))
  const label = (id: string) => { const l = levels.find((x) => x.id === id); return l ? `${l.subject?.name ?? ''} — ${l.name}` : '' }
  return {
    canShow: checkPermission(user.role as Role, 'ratings', 'update'),
    levels: [...new Set(mine.map((r) => r.levelId))].map((id) => { const x = mine.filter((r) => r.levelId === id); return { id, name: label(id), n: x.length, half: average(x.filter((r) => r.stage === 'HALF').map((r) => r.stars)), end: average(x.filter((r) => r.stage === 'END').map((r) => r.stars)), low: x.filter((r) => isLow(r.stars)).length } }).sort((a, b) => (a.half ?? a.end ?? 9) - (b.half ?? b.end ?? 9)),
    rows: mine.slice(0, 100).map((r) => { const k = kids.find((x) => x.id === r.studentId)!; return { id: r.id, studentId: r.studentId, child: `${k.firstName} ${k.lastName}`.trim(), course: label(r.levelId), stage: r.stage, stars: r.stars, comment: r.comment, at: r.createdAt, complaintId: r.complaintId, publicState: r.publicState, familyOk: r.familyOk, publicText: r.publicText, canAsk: canAsk(r) } }),
  }
}
const grown = (dob: Date | null | undefined) => !!dob && ageOn(dob, cairoYmd()) >= 18
/** ASK = the family is asked · SHOW / HIDE = on the website or not */
export async function decideRating(user: User, id: string, action: 'ASK' | 'SHOW' | 'HIDE', text?: string): Promise<Out> {
  const r = await prisma.courseRating.findUnique({ where: { id } })
  const s = r && (await prisma.student.findFirst({ where: { AND: [studentWhere(await loadPlaces(user)), { id: r.studentId }] }, select: { firstName: true, lastName: true, dateOfBirth: true, userId: true, guardians: { select: { firstName: true, lastName: true, user: { select: { id: true, isActive: true } } } } } }))
  if (!r || !s) return no('NOT_FOUND', 'Rating not found', 'التقييم مش موجود', 404)
  const by = { decidedById: user.id, decidedAt: new Date() }
  if (action === 'HIDE') { await prisma.courseRating.update({ where: { id }, data: { publicState: 'HIDDEN', ...by } }); return { ok: true, value: {} } }
  if (action === 'SHOW') {
    if (r.familyOk !== true) return no('NO_CONSENT', 'The family has not agreed', 'الأهل لسه ماوافقوش', 409)
    await prisma.courseRating.update({ where: { id }, data: { publicState: 'SHOWN', ...by } })
    return { ok: true, value: {} }
  }
  if (!canAsk(r)) return no('NOT_ASKABLE', 'Only a good rating with words, once', 'التقييم الحلو اللي فيه كلام بس، ومرة واحدة', 409)
  const words = (text ?? r.comment ?? '').trim().slice(0, 400)
  if (publicTextProblem(words, [s.firstName, s.lastName, ...s.guardians.flatMap((g) => [g.firstName, g.lastName])])) return no('TEXT', 'No names, numbers or links in the words everybody reads', 'من غير أسماء ولا أرقام ولا لينكات في الكلام اللي الناس هتقراه')
  const parents = s.guardians.flatMap((g) => (g.user?.isActive ? [g.user.id] : []))
  const to = parents.length ? parents : grown(s.dateOfBirth) && s.userId ? [s.userId] : []
  if (!to.length) return no('NOBODY', 'No parent account to ask', 'مفيش حساب ولي أمر نسأله', 409)
  await prisma.courseRating.update({ where: { id }, data: { publicState: 'ASKED', publicText: words, ...by } })
  await notifyUsers(to, 'COURSE_WORDS', { title: 'May we show your words?', titleAr: 'تسمح نعرض كلامك؟', message: 'We liked what you wrote about the course and want to show it on its page, without any name.', messageAr: 'عجبنا كلامك عن الكورس وعايزين نعرضه في صفحته، من غير أي اسم.', relatedId: r.studentId })
  return { ok: true, value: {} }
}
/** the family answers; a «yes» can be taken back at any time */
export async function familyAnswer(studentId: string, id: string, ok: boolean, userId: string, byRole: 'PARENT' | 'STUDENT'): Promise<Out> {
  const r = await prisma.courseRating.findFirst({ where: { id, studentId, publicState: { not: null } }, select: { id: true } })
  if (!r) return no('NOT_FOUND', 'Rating not found', 'التقييم مش موجود', 404)
  if (byRole === 'STUDENT') { const s = await prisma.student.findUnique({ where: { id: studentId }, select: { dateOfBirth: true } }); if (!grown(s?.dateOfBirth)) return no('PARENT_ONLY', 'A parent answers this', 'ولي الأمر هو اللي يرد', 403) }
  await prisma.courseRating.update({ where: { id }, data: { familyOk: ok, familyOkById: userId, familyOkAt: new Date(), ...(ok ? {} : { publicState: 'HIDDEN' }) } })
  return { ok: true, value: {} }
}
/** the course page on the website: words without a name */
export async function publicRatings(levelIds: string[]) {
  if (!levelIds.length) return []
  const rows = await prisma.courseRating.findMany({ where: { levelId: { in: levelIds }, publicState: 'SHOWN', familyOk: true }, orderBy: { decidedAt: 'desc' }, take: 6, select: { id: true, stars: true, publicText: true, byRole: true, publicState: true, familyOk: true } })
  return rows.filter(isPublic).map((r) => ({ id: r.id, stars: r.stars, text: r.publicText ?? '', by: r.byRole as 'PARENT' | 'STUDENT' }))
}
/** good words the family allowed and nobody put on the page yet */
export async function wordsReady(user: User) {
  const kids = studentWhere(await loadPlaces(user))
  const rows = await prisma.courseRating.findMany({ where: { publicState: 'ASKED', familyOk: true }, select: { studentId: true } })
  return rows.length ? prisma.student.count({ where: { AND: [kids, { id: { in: rows.map((r) => r.studentId) } }] } }) : 0
}
