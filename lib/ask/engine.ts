/** S2769 «ask the engineer» — server only. A question goes to the instructor of the child's group (a recorded course: the
 *  answering team, shared out), with a time to answer; a manager reads every word of his places. */
import type { Prisma, Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { canManageGroupLessons, studentLessonAccess } from '@/lib/lms/engine'
import { examOf } from '@/lib/exam/engine'
import { groupWhere, loadPlaces } from '@/lib/places/server'
import { activeUserIds } from '@/lib/users/active'
import { notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { staffNames } from '@/lib/contacts/contact-log'
import { answerTeam, askProblem, fixedProblem, late, mergeAskSettings, pickAnswerer, repeatedNow, replyNumbers, type AskSettings } from './rules'

type User = { id: string; role: string; campusId?: string | null }
type Out<T = object> = { ok: true; value: T } | { ok: false; code: string; message: string; status: number }
const no = (code: string, en: string, ar: string, status = 400): Out<never> => ({ ok: false, code, message: `${en} · ${ar}`, status })
const KEY = 'ask.settings'
export const askSettings = async (): Promise<AskSettings> => mergeAskSettings(await getSetting(KEY, null))
export const saveAskSettings = async (v: AskSettings, userId: string) => { await setSetting(KEY, v, userId); return v }

async function shareOut(people: string[]) {
  if (people.length < 2) return people[0] ?? null
  const [open, last] = await Promise.all([
    prisma.lessonQuestion.groupBy({ by: ['assigneeId'], where: { assigneeId: { in: people }, status: 'OPEN' }, _count: { _all: true } }),
    prisma.lessonQuestion.groupBy({ by: ['assigneeId'], where: { assigneeId: { in: people } }, _max: { createdAt: true } }),
  ])
  return pickAnswerer(people, new Map(people.map((id) => [id, { open: open.find((o) => o.assigneeId === id)?._count._all ?? 0, last: last.find((o) => o.assigneeId === id)?._max.createdAt?.getTime() ?? 0 }])))
}
async function answererOf(groupId: string, s: AskSettings): Promise<string | null> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { kind: true, campusId: true, level: { select: { id: true, subjectId: true, subject: { select: { trackId: true } } } }, subjectOfferings: { select: { teacher: { select: { userId: true } } } } } })
  const active = (ids: (string | null | undefined)[]) => activeUserIds(ids.filter((x): x is string => !!x))
  let one: string | null = null
  if (g?.kind === 'RECORDED') {
    let people = await active(answerTeam(s))
    if (!people.length && g.level) {
      const { id: levelId, subjectId, subject } = g.level
      const able = await prisma.teacherQualifiedSubject.findMany({ where: { teacher: { isActive: true, partnerId: null }, OR: [{ levelId }, { subjectId }, ...(subject.trackId ? [{ trackId: subject.trackId }] : [])] }, select: { teacher: { select: { userId: true } } } })
      people = await active([...new Set(able.map((q) => q.teacher.userId))])
    }
    one = await shareOut(people)
  } else [one = null] = await active((g?.subjectOfferings ?? []).map((o) => o.teacher?.userId))
  return one ?? (await usersWithPermission('lesson_quality', 'approve', g?.campusId))[0] ?? null
}

// ── the child ──
export async function askQuestion(studentId: string, groupId: string, sessionId: string, text: string): Promise<Out<{ id: string }>> {
  const s = await askSettings(), body = text.trim().slice(0, 600)
  if (!s.on) return no('ASK_OFF', 'Questions are switched off now', 'الأسئلة مقفولة دلوقتي', 403)
  const access = await studentLessonAccess(studentId, groupId, sessionId, 'OPEN')
  if (!access.ok) return no(access.code ?? 'FORBIDDEN', 'This lesson is not open', 'الدرس ده مش مفتوح', 403)
  if ((await examOf(studentId, sessionId, groupId)).state === 'RUNNING') return no('EXAM_RUNNING', 'Finish the exam first', 'خلّص الامتحان الأول', 409)
  const bad = askProblem(body)
  if (bad === 'SHORT') return no('SHORT', 'Write your question in a full sentence', 'اكتب سؤالك في جملة كاملة')
  if (bad) return no('CONTACT', 'Without phone numbers, accounts or links', 'من غير أرقام تليفون ولا حسابات ولا لينكات')
  const since = new Date(Date.now() - 86_400_000)
  if ((await prisma.lessonQuestion.count({ where: { studentId, createdAt: { gte: since } } })) >= s.perDay) return no('TOO_MANY', 'Enough questions for today — ask again tomorrow', 'كفاية أسئلة النهارده، اسأل تاني بكرة', 429)
  const same = await prisma.lessonQuestion.findFirst({ where: { studentId, sessionId, body, status: 'OPEN' }, select: { id: true } })
  if (same) return { ok: true, value: same } // pressed twice
  const g = await prisma.classSection.findUniqueOrThrow({ where: { id: groupId }, select: { campusId: true, levelId: true, className: true, sectionName: true } })
  const number = access.state?.number ?? 0, assigneeId = await answererOf(groupId, s)
  const q = await prisma.lessonQuestion.create({ data: { studentId, sessionId, classSectionId: groupId, campusId: g.campusId, levelId: g.levelId, sessionNumber: number, body, assigneeId, dueAt: new Date(Date.now() + s.replyHours * 3_600_000) } })
  const who = await prisma.student.findUnique({ where: { id: studentId }, select: { firstName: true } })
  await notifyUsers([assigneeId], 'LESSON_ASK', { title: `${who?.firstName ?? 'A student'} asks about session ${number}`, titleAr: `${who?.firstName ?? 'طالب'} بيسأل في الحصة ${number}`, message: body.slice(0, 140), messageAr: body.slice(0, 140), relatedId: q.id }, { campusId: g.campusId })
  if (g.levelId) {
    const children = await prisma.lessonQuestion.groupBy({ by: ['studentId'], where: { levelId: g.levelId, sessionNumber: number, status: { not: 'CLOSED' }, createdAt: { gte: new Date(Date.now() - 60 * 86_400_000) } } })
    const mineBefore = await prisma.lessonQuestion.count({ where: { levelId: g.levelId, sessionNumber: number, studentId, id: { not: q.id }, status: { not: 'CLOSED' } } })
    if (!mineBefore && repeatedNow(children.length, s.repeatAt)) await notifyUsers(await usersWithPermission('curriculum', 'approve'), 'LESSON_ASK_MANY', { title: `${children.length} children asked in one lesson`, titleAr: `الأطفال بيسألوا كتير في حصة واحدة (${children.length})`, message: `${g.className} · session ${number}: the explanation may need work`, messageAr: `${g.className} · حصة ${number}: ممكن الشرح محتاج يتوضّح`, relatedId: q.id })
  }
  return { ok: true, value: { id: q.id } }
}

/** his own questions + the fixed answers of this lesson (hidden while an exam runs) */
export async function lessonQuestionsFor(studentId: string, groupId: string, sessionId: string, asParent: boolean): Promise<Out<object>> {
  const access = await studentLessonAccess(studentId, groupId, sessionId, 'OPEN')
  if (!access.ok) return no(access.code ?? 'FORBIDDEN', 'This lesson is not open', 'الدرس ده مش مفتوح', 403)
  const s = await askSettings()
  if ((await examOf(studentId, sessionId, groupId)).state === 'RUNNING') return { ok: true, value: { on: false, mine: [], fixed: [] } }
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { levelId: true } }), number = access.state?.number ?? 0
  const pick = { id: true, body: true, answer: true, status: true, dueAt: true, createdAt: true, answeredAt: true, helped: true } as const
  const [mine, fixed] = await Promise.all([
    prisma.lessonQuestion.findMany({ where: { studentId, classSectionId: groupId, sessionId, status: { not: 'CLOSED' } }, select: pick, orderBy: { createdAt: 'desc' }, take: 20 }),
    prisma.lessonQuestion.findMany({ where: { levelId: g?.levelId ?? '-', sessionNumber: number, status: 'ANSWERED', OR: [{ fixedFor: 'ALL' }, { fixedFor: 'GROUP', classSectionId: groupId }] }, select: { id: true, fixedBody: true, answer: true }, orderBy: { answeredAt: 'desc' }, take: 20 }),
  ])
  if (!asParent) await prisma.lessonQuestion.updateMany({ where: { studentId, sessionId, status: 'ANSWERED', seenAt: null }, data: { seenAt: new Date() } })
  return { ok: true, value: { on: s.on, replyHours: s.replyHours, mine, fixed: fixed.filter((f) => !mine.some((m) => m.id === f.id)).map((f) => ({ id: f.id, body: f.fixedBody, answer: f.answer })) } }
}
export async function sayHelped(studentId: string, id: string, helped: boolean): Promise<Out> {
  const n = await prisma.lessonQuestion.updateMany({ where: { id, studentId, status: 'ANSWERED' }, data: { helped } })
  return n.count ? { ok: true, value: {} } : no('NOT_FOUND', 'Question not found', 'السؤال مش موجود', 404)
}

// ── the team ──
/** managers: every question of their places · an instructor: his groups and what was given to him · others: only what was given to them */
export async function questionScope(user: User): Promise<Prisma.LessonQuestionWhereInput | null> {
  if (checkPermission(user.role as Role, 'lesson_quality', 'read')) {
    const groups = await prisma.classSection.findMany({ where: groupWhere(await loadPlaces(user)), select: { id: true } })
    return { OR: [{ assigneeId: user.id }, { classSectionId: { in: groups.map((g) => g.id) } }] }
  }
  if (user.role === 'TEACHER') {
    const t = await prisma.teacher.findFirst({ where: { userId: user.id }, select: { id: true } })
    const groups = t ? await prisma.subjectOffering.findMany({ where: { teacherId: t.id }, select: { classSectionId: true } }) : []
    return { OR: [{ assigneeId: user.id }, { classSectionId: { in: groups.map((g) => g.classSectionId).filter((x): x is string => !!x) } }] }
  }
  if (['STUDENT', 'PARENT', 'GUARDIAN', 'PARTNER'].includes(user.role)) return null
  return (await prisma.lessonQuestion.count({ where: { assigneeId: user.id } })) || answerTeam(await askSettings()).includes(user.id) ? { assigneeId: user.id } : null
}
const canFixAll = (user: User) => checkPermission(user.role as Role, 'curriculum', 'update')

export async function questionBoard(user: User, tab: 'OPEN' | 'DONE', days: number) {
  const scope = await questionScope(user)
  if (!scope) return null
  const since = new Date(Date.now() - Math.min(Math.max(days, 1), 365) * 86_400_000), now = new Date()
  const [rows, all] = await Promise.all([
    prisma.lessonQuestion.findMany({ where: { AND: [scope, tab === 'OPEN' ? { status: 'OPEN' } : { status: { not: 'OPEN' }, createdAt: { gte: since } }] }, orderBy: tab === 'OPEN' ? { dueAt: 'asc' } : { answeredAt: 'desc' }, take: 200 }),
    prisma.lessonQuestion.findMany({ where: { AND: [scope, { createdAt: { gte: since } }] }, select: { status: true, createdAt: true, answeredAt: true, dueAt: true, helped: true, sessionId: true, sessionNumber: true, classSectionId: true, levelId: true, studentId: true }, take: 5000 }),
  ])
  const ids = <T,>(f: (r: (typeof rows)[number]) => T | null) => [...new Set(rows.flatMap((r) => { const v = f(r); return v == null ? [] : [v] }))]
  const [groups, students, names, levels] = await Promise.all([
    prisma.classSection.findMany({ where: { id: { in: ids((r) => r.classSectionId) } }, select: { id: true, className: true, sectionName: true } }),
    prisma.student.findMany({ where: { id: { in: ids((r) => r.studentId) } }, select: { id: true, firstName: true, lastName: true } }),
    staffNames([...ids((r) => r.assigneeId), ...ids((r) => r.answeredById)]),
    prisma.level.findMany({ where: { id: { in: [...new Set(all.flatMap((r) => (r.levelId ? [r.levelId] : [])))] } }, select: { id: true, name: true, subject: { select: { name: true } } } }),
  ])
  const most = new Map<string, { level: string; session: number; sessionId: string; n: number; children: Set<string> }>()
  for (const r of all) if (r.status !== 'CLOSED') {
    const l = levels.find((x) => x.id === r.levelId), k = `${r.levelId}:${r.sessionNumber}`, m = most.get(k) ?? { level: l ? `${l.subject.name} — ${l.name}` : '', session: r.sessionNumber, sessionId: r.sessionId, n: 0, children: new Set<string>() }
    m.n++; m.children.add(r.studentId); most.set(k, m)
  }
  return {
    numbers: replyNumbers(all, now), canFixAll: canFixAll(user), canSet: checkPermission(user.role as Role, 'lesson_quality', 'update'),
    most: [...most.values()].map(({ children, ...m }) => ({ ...m, children: children.size })).filter((m) => m.n > 1).sort((a, b) => b.children - a.children || b.n - a.n).slice(0, 20),
    rows: rows.map((r) => {
      const g = groups.find((x) => x.id === r.classSectionId), s = students.find((x) => x.id === r.studentId)
      return { id: r.id, body: r.body, session: r.sessionNumber, sessionId: r.sessionId, group: g ? `${g.className} ${g.sectionName}` : '', child: s ? `${s.firstName} ${s.lastName}`.trim() : '', at: r.createdAt, dueAt: r.dueAt, late: late(r, now), status: r.status, answer: r.answer, answeredAt: r.answeredAt, helped: r.helped, fixedFor: r.fixedFor, fixedBody: r.fixedBody, to: names.get(r.assigneeId ?? '') ?? null, by: names.get(r.answeredById ?? '') ?? null }
    }),
  }
}

export interface AnswerInput { answer?: string; close?: boolean; fixedFor?: 'GROUP' | 'ALL' | null; fixedBody?: string }
export async function answerQuestion(user: User, id: string, i: AnswerInput): Promise<Out> {
  const q = await prisma.lessonQuestion.findUnique({ where: { id } })
  if (!q) return no('NOT_FOUND', 'Question not found', 'السؤال مش موجود', 404)
  if (q.assigneeId !== user.id && !(await canManageGroupLessons(user, q.classSectionId))) return no('FORBIDDEN', 'Not your group', 'مش جروبك', 403)
  if (i.close) {
    await prisma.lessonQuestion.updateMany({ where: { id, status: 'OPEN' }, data: { status: 'CLOSED', answeredById: user.id, answeredAt: new Date() } })
    return { ok: true, value: {} }
  }
  const answer = (i.answer ?? q.answer ?? '').trim().slice(0, 2000)
  if (answer.length < 2) return no('SHORT', 'Write the answer', 'اكتب الإجابة')
  if (i.fixedFor === 'ALL' && !canFixAll(user)) return no('FORBIDDEN', 'Only the curriculum team makes it for everyone', 'فريق المنهج بس اللي يخليها للكل', 403)
  const s = await prisma.student.findUnique({ where: { id: q.studentId }, select: { firstName: true, lastName: true, userId: true } })
  const fixedBody = (i.fixedBody ?? q.fixedBody ?? q.body).trim().slice(0, 600)
  if (i.fixedFor) {
    const bad = fixedProblem(fixedBody, answer, [s?.firstName ?? '', s?.lastName ?? ''])
    if (bad) return no(bad, 'Write the question for everybody: no names, numbers or links', 'اكتب السؤال بشكل عام: من غير أسماء ولا أرقام ولا لينكات')
  }
  const first = q.status === 'OPEN'
  await prisma.lessonQuestion.update({ where: { id }, data: {
    status: 'ANSWERED', answer, ...(first ? { answeredById: user.id, answeredAt: new Date() } : {}), ...(answer !== q.answer ? { seenAt: null, helped: null } : {}),
    ...(i.fixedFor !== undefined ? { fixedFor: i.fixedFor, fixedBody: i.fixedFor ? fixedBody : null, fixedById: i.fixedFor ? user.id : null } : {}),
  } })
  if (answer !== q.answer) await notifyUsers([s?.userId], 'LESSON_ANSWER', { title: 'Your question was answered', titleAr: 'المهندس رد على سؤالك', message: answer.slice(0, 140), messageAr: answer.slice(0, 140), relatedId: `${q.sessionId}?g=${q.classSectionId}` })
  return { ok: true, value: {} }
}

export async function openCount(user: User) {
  const scope = await questionScope(user)
  if (!scope) return 0
  // a manager hears about late ones only; the one who answers sees them all
  return prisma.lessonQuestion.count({ where: { AND: [scope, { status: 'OPEN' }, checkPermission(user.role as Role, 'lesson_quality', 'read') ? { OR: [{ assigneeId: user.id }, { dueAt: { lt: new Date() } }] } : {}] } })
}
/** for the automatic task: one task per instructor and group while something waits */
export async function questionsForTasks() {
  const rows = await prisma.lessonQuestion.findMany({ where: { status: 'OPEN' }, orderBy: { dueAt: 'asc' }, take: 1000 })
  const groups = await prisma.classSection.findMany({ where: { id: { in: [...new Set(rows.map((r) => r.classSectionId))] } }, select: { id: true, className: true, sectionName: true } })
  const seen = new Set<string>()
  return rows.flatMap((r) => {
    const k = `${r.assigneeId}:${r.classSectionId}`
    if (seen.has(k)) return []
    seen.add(k)
    const g = groups.find((x) => x.id === r.classSectionId)
    return [{ ref: r.id, campusId: r.campusId, assigneeId: r.assigneeId, groupId: r.classSectionId, name: g ? `${g.className} ${g.sectionName}` : '', deadlineAt: r.dueAt }]
  })
}
