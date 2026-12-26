/** S2771: the exam of a lecture — server only (rules in ./rules.ts). One row per child + session + group (LessonExam). */
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { visibleTo } from '@/lib/curriculum/blocks'
import { deadlineOf, examParts, examState, pctOf, readWork, type ExamState, type SessionWork } from './rules'

type Row = Prisma.LessonExamGetPayload<object>
const keyOf = (studentId: string, sessionId: string, classSectionId: string) => ({ studentId_sessionId_classSectionId: { studentId, sessionId, classSectionId } })
export const workOf = async (sessionId: string): Promise<SessionWork> => readWork((await prisma.curriculumSession.findUnique({ where: { id: sessionId }, select: { work: true } }))?.work)

export async function examOf(studentId: string, sessionId: string, groupId: string): Promise<{ work: SessionWork; row: Row | null; state: ExamState }> {
  const work = await workOf(sessionId)
  if (work.kind !== 'EXAM') return { work, row: null, state: 'NONE' }
  let row = await prisma.lessonExam.findUnique({ where: keyOf(studentId, sessionId, groupId) })
  const state = examState(work, row, new Date())
  if (row && state === 'OVER' && !row.endedAt) row = await finishExam(row, 'TIME')
  return { work, row, state }
}

/** The door of every part of an exam lecture (video, file, media…): only while his clock runs. */
export async function examDoor(studentId: string, sessionId: string, groupId: string): Promise<{ code: string; message: string } | null> {
  const { state } = await examOf(studentId, sessionId, groupId)
  if (state === 'NOT_STARTED') return { code: 'EXAM_NOT_STARTED', message: 'Press «Start the exam» first · دوس «ابدأ الامتحان» الأول' }
  if (state === 'OVER') return { code: 'EXAM_OVER', message: 'This exam is over · الامتحان ده خلص' }
  return null
}

export async function startExam(studentId: string, sessionId: string, groupId: string) {
  const { work, state } = await examOf(studentId, sessionId, groupId)
  if (work.kind !== 'EXAM') return { ok: false as const, code: 'NOT_EXAM', message: 'This lesson is not an exam · الدرس ده مش امتحان' }
  if (state === 'OVER') return { ok: false as const, code: 'EXAM_OVER', message: 'You already took this exam · إنت دخلت الامتحان ده قبل كده' }
  if (state === 'NOT_STARTED') {
    const now = new Date()
    const clock = { startedAt: now, deadlineAt: deadlineOf(now, work.minutes) }
    // two taps = one exam (the unique key, and `waiting` once); the first clock stays
    const again = await prisma.lessonExam.updateMany({ where: { studentId, sessionId, classSectionId: groupId, waiting: true }, data: { ...clock, waiting: false } })
    if (!again.count) {
      const made = await prisma.lessonExam.create({ data: { studentId, sessionId, classSectionId: groupId, ...clock } }).catch((e: { code?: string }) => { if (e.code !== 'P2002') throw e; return null })
      // answers from the days this lecture was an explanation never count in the exam
      if (made) await clearAnswers(studentId, sessionId, groupId)
    }
  }
  return { ok: true as const, value: {} }
}

const answerBlocks = async (sessionId: string) => (await prisma.curriculumBlock.findMany({ where: { sessionId, type: { in: ['VIDEO', 'HTML'] } }, select: { id: true } })).map((b) => b.id)
async function clearAnswers(studentId: string, sessionId: string, groupId: string) {
  const where = { studentId, classSectionId: groupId, blockId: { in: await answerBlocks(sessionId) } }
  await prisma.$transaction([prisma.videoAnswer.deleteMany({ where }), prisma.h5PResult.deleteMany({ where }), prisma.lessonState.deleteMany({ where })])
}

export async function endExam(studentId: string, sessionId: string, groupId: string) {
  const { row, state } = await examOf(studentId, sessionId, groupId)
  if (!row) return { ok: false as const, code: 'EXAM_NOT_STARTED', message: 'Not started yet · لسه مابدأش' }
  if (state === 'RUNNING') await finishExam(row, 'SELF')
  return { ok: true as const, value: {} }
}

/** Counts the mark on the server and closes the exam — once. */
export async function finishExam(row: Row, endedBy: 'SELF' | 'TIME'): Promise<Row> {
  const took = await prisma.lessonExam.updateMany({ where: { id: row.id, endedAt: null }, data: { endedAt: endedBy === 'TIME' ? row.deadlineAt : new Date(), endedBy } })
  if (took.count !== 1) return prisma.lessonExam.findUniqueOrThrow({ where: { id: row.id } })
  const blocks = (await prisma.curriculumBlock.findMany({ where: { sessionId: row.sessionId } })).filter((b) => visibleTo(b.audience, 'STUDENT') && b.type !== 'QUIZ' && b.type !== 'ASSIGNMENT')
  const done = await markExam(row, blocks)
  // the lecture is done: the next one may open (what he left empty is simply zero)
  for (const b of blocks) await prisma.lessonProgress.upsert({ where: { studentId_blockId: { studentId: row.studentId, blockId: b.id } }, create: { studentId: row.studentId, blockId: b.id, sessionId: row.sessionId, classSectionId: row.classSectionId }, update: {} })
  return done
}

async function markExam(row: Row, blocks: { id: string; type: string; sessionId: string }[]): Promise<Row> {
  let score = 0, max = 0
  const video = await import('@/lib/videos/interactive-engine'), h5p = await import('@/lib/h5p/engine')
  for (const b of blocks) {
    const r = b.type === 'VIDEO' ? await video.examVideoMark(b.id, row.studentId, row.classSectionId) : b.type === 'HTML' ? await h5p.examHtmlMark(b.id, row.studentId, row.classSectionId) : null
    if (r) { score += r.score; max += r.max }
  }
  return prisma.lessonExam.update({ where: { id: row.id }, data: { score: max ? Math.round(score * 100) / 100 : null, maxScore: max || null } })
}

/** a «build it» photo was approved after the exam: the mark is counted again */
export async function remarkExam(studentId: string, sessionId: string, groupId: string) {
  const row = await prisma.lessonExam.findUnique({ where: keyOf(studentId, sessionId, groupId) })
  if (row?.endedAt) await markExam(row, await prisma.curriculumBlock.findMany({ where: { sessionId, audience: { not: 'INSTRUCTOR' } }, select: { id: true, type: true, sessionId: true } }))
}

/** exams whose time ran out with nobody looking (daily, and before a level result reads the marks) */
export async function closeLateExams(where: Prisma.LessonExamWhereInput = {}) {
  const late = await prisma.lessonExam.findMany({ where: { ...where, endedAt: null, waiting: false, deadlineAt: { lt: new Date(Date.now() - 10_000) } }, take: 500 })
  for (const r of late) await finishExam(r, 'TIME')
  return { closed: late.length }
}

/** marks of the finished exams of a child in these groups: percent per exam + their session ids */
export async function examMarks(studentId: string, groupIds: string[]) {
  await closeLateExams({ studentId, classSectionId: { in: groupIds } })
  const rows = await prisma.lessonExam.findMany({ where: { studentId, classSectionId: { in: groupIds }, endedAt: { not: null } } })
  return { sessionIds: rows.map((r) => r.sessionId), percents: rows.flatMap((r) => { const p = pctOf(r.score, r.maxScore); return p == null ? [] : [p] }) }
}

/** what the child sees on the lecture page */
export function examForStudent(e: { work: SessionWork; row: Row | null; state: ExamState }, parts: number) {
  return e.state === 'NONE' ? null : {
    state: e.state, minutes: e.work.minutes, parts, now: new Date().toISOString(),
    startedAt: e.row?.startedAt.toISOString() ?? null, deadlineAt: e.row?.deadlineAt.toISOString() ?? null, endedBy: e.row?.endedBy ?? null,
    score: e.state === 'OVER' ? e.row?.score ?? null : null, maxScore: e.state === 'OVER' ? e.row?.maxScore ?? null : null, percent: e.state === 'OVER' ? pctOf(e.row?.score ?? null, e.row?.maxScore ?? null) : null,
  }
}

/** the group's sheet for the instructor */
export async function groupExam(groupId: string, sessionId: string) {
  const work = await workOf(sessionId)
  if (work.kind !== 'EXAM') return null
  await closeLateExams({ classSectionId: groupId, sessionId })
  const [enr, rows] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, select: { student: { select: { id: true, firstName: true, lastName: true } } }, orderBy: { student: { firstName: 'asc' } } }),
    prisma.lessonExam.findMany({ where: { classSectionId: groupId, sessionId } }),
  ])
  const students = enr.map(({ student: s }) => {
    const r = rows.find((x) => x.studentId === s.id) ?? null
    return { studentId: s.id, name: `${s.firstName} ${s.lastName}`.trim(), state: examState(work, r, new Date()), endedBy: r?.endedBy ?? null, score: r?.score ?? null, maxScore: r?.maxScore ?? null, percent: pctOf(r?.score ?? null, r?.maxScore ?? null), again: ((r?.history as unknown[] | null) ?? []).length }
  })
  const marks = students.flatMap((s) => (s.percent == null ? [] : [s.percent]))
  return { minutes: work.minutes, students, average: marks.length ? Math.round((marks.reduce((a, b) => a + b, 0) / marks.length) * 10) / 10 : null }
}

/** «another try» (the net cut, he was ill): the old try stays written in the history; a reason is a must. */
export async function examAgain(groupId: string, sessionId: string, studentId: string, reason: string, userId: string) {
  const row = await prisma.lessonExam.findUnique({ where: keyOf(studentId, sessionId, groupId) })
  if (!row) return { ok: false as const, code: 'EXAM_NOT_STARTED', message: 'He has not started it yet · لسه مابدأهوش' }
  if (row.waiting) return { ok: true as const, value: {} }
  if (!row.endedAt && row.deadlineAt > new Date()) return { ok: false as const, code: 'EXAM_RUNNING', message: 'He is in the exam now · هو جوه الامتحان دلوقتي' }
  const history = [...((row.history as unknown[] | null) ?? []), { startedAt: row.startedAt, endedAt: row.endedAt, endedBy: row.endedBy, score: row.score, maxScore: row.maxScore, reason: reason.slice(0, 300), byUserId: userId, at: new Date() }]
  await prisma.lessonExam.update({ where: { id: row.id }, data: { history: history as unknown as Prisma.InputJsonValue, endedAt: null, endedBy: null, score: null, maxScore: null, waiting: true } })
  await clearAnswers(studentId, sessionId, groupId)
  return { ok: true as const, value: {} }
}

export async function examCheck(sessionId: string) {
  const blocks = (await prisma.curriculumBlock.findMany({ where: { sessionId }, select: { type: true, data: true, titleAr: true, titleEn: true, audience: true } })).filter((b) => visibleTo(b.audience, 'STUDENT'))
  const { fileKey } = await import('@/lib/h5p/engine'), { keyGroups } = await import('@/lib/h5p/html-key')
  const keys = new Map<string, number>()
  for (const b of blocks) { const id = (b.data as { fileId?: string } | null)?.fileId; if (b.type === 'HTML' && id) keys.set(id, keyGroups(await fileKey(id)).length) }
  return examParts(blocks, (id) => keys.get(id) ?? 0)
}

export async function saveWork(sessionId: string, work: SessionWork) {
  await prisma.curriculumSession.update({ where: { id: sessionId }, data: { work: work.kind === 'EXPLAIN' ? Prisma.DbNull : (work as unknown as Prisma.InputJsonValue) } })
  return work.kind === 'EXAM' ? examCheck(sessionId) : { questions: 0, warnings: [] }
}
