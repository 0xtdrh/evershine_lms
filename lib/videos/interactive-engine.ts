/**
 * S75 (owner 29/11): interactive lesson video — the server side. Server-only.
 * - Who answers: the student whose lesson is open in that group (module `lms` on). Staff who read the curriculum may
 *   «preview» (graded, nothing saved). Parents never open lesson content (they see results in reports).
 * - Each answer is graded HERE (rules in interactive.ts); the right answer / explanation is sent back only after it.
 * - The video's total goes into H5PResult like H5P / HTML: instructor results page, level results (activities),
 *   lesson gates («activities»), monthly / level reports. Best score kept; «try again» clears the answers only.
 */

import type { Prisma, Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { isModuleOn } from '@/lib/platform/settings'
import { visibleTo } from '@/lib/curriculum/blocks'
import { studentLessonAccess } from '@/lib/lms/engine'
import { workOf } from '@/lib/exam/engine'
import { workInteractive } from '@/lib/exam/rules'
import { fillVals, formulaValues, gradeItem, hasAnswer, parseInteractive, summarize, type Answer, type InteractiveItem, type InteractiveVideo, type StoredAnswer } from './interactive'

type User = { id: string; role: string }
type Fail = { ok: false; code: string; message: string }
const fail = (code: string, message: string): Fail => ({ ok: false, code, message })

async function loadVideo(blockId: string) {
  const b = await prisma.curriculumBlock.findUnique({ where: { id: blockId }, select: { id: true, type: true, sessionId: true, audience: true, data: true } })
  if (!b || b.type !== 'VIDEO') return null
  const iv = parseInteractive((b.data as { interactive?: unknown } | null)?.interactive)
  return iv ? { ...b, iv } : null
}

type Who = { ok: true; studentId: string | null; preview: boolean; exam?: boolean; block: NonNullable<Awaited<ReturnType<typeof loadVideo>>> } | Fail
export async function who(user: User, blockId: string, groupId: string | null): Promise<Who> {
  const block = await loadVideo(blockId)
  if (!block) return fail('NOT_FOUND', 'Interactive video not found')
  if (user.role === 'STUDENT') {
    if (!groupId) return fail('NOT_FOUND', 'Group missing')
    if (!(await isModuleOn('lms'))) return fail('MODULE_OFF', 'Lessons are not switched on')
    const s = await prisma.student.findFirst({ where: { userId: user.id }, select: { id: true } })
    if (!s || !visibleTo(block.audience, 'STUDENT')) return fail('FORBIDDEN', 'Not allowed')
    const a = await studentLessonAccess(s.id, groupId, block.sessionId)
    if (!a.ok) return fail(a.code ?? 'FORBIDDEN', a.message ?? 'Not allowed')
    // S2771: a homework never shows the right answer; an exam says nothing until its end
    const kind = (await workOf(block.sessionId)).kind
    return { ok: true, studentId: s.id, preview: false, exam: kind === 'EXAM', block: { ...block, iv: workInteractive(block.iv, kind) } }
  }
  if (!checkPermission(user.role as Role, 'curriculum', 'read')) return fail('FORBIDDEN', 'Not allowed')
  return { ok: true, studentId: null, preview: true, block }
}

const both = (en: string, ar: string) => ({ en: en || ar, ar: ar || en })
type Row = { itemId: string; answer: Prisma.JsonValue; correct: boolean | null; firstCorrect: boolean; tries: number; points: number; maxPoints: number; hintUsed?: boolean }
const stored = (r: Row): StoredAnswer => ({ itemId: r.itemId, correct: r.correct, firstCorrect: r.firstCorrect, points: r.points, maxPoints: r.maxPoints, tries: r.tries, hintUsed: r.hintUsed })
/** the question text with THIS student's numbers (FORMULA) */
const qText = (i: InteractiveItem, seed: string) => { const v = i.qtype === 'FORMULA' ? formulaValues(i, seed) : {}; return both(fillVals(i.textEn, v), fillVals(i.textAr, v)) }

/** The details rows kept with the result (same shape as HTML files: the instructor sees each question). */
function detailsOf(iv: InteractiveVideo, rows: Row[], seed: string) {
  return iv.items.filter((i) => i.kind === 'QUESTION').flatMap((i) => {
    const r = rows.find((x) => x.itemId === i.id)
    if (!r || r.tries < 1) return []
    const g = gradeItem(i, r.answer as Answer, undefined, seed)
    return [{ id: i.id, question: qText(i, seed).ar.slice(0, 300), ...(r.hintUsed ? { hint: true } : {}), answer: g.answerText.slice(0, 200), correct: r.correct === true, firstCorrect: r.firstCorrect, tries: r.tries, score: r.points, max: r.maxPoints, ...(r.correct === null ? { written: true } : {}) }]
  })
}

async function refreshResult(iv: InteractiveVideo, block: { id: string; sessionId: string }, studentId: string, groupId: string, wasDone = false) {
  const rows = await prisma.videoAnswer.findMany({ where: { blockId: block.id, studentId, classSectionId: groupId } })
  const sum = summarize(iv, rows.map(stored))
  const key = { blockId_studentId_classSectionId: { blockId: block.id, studentId, classSectionId: groupId } }
  const old = await prisma.h5PResult.findUnique({ where: key })
  const max = sum.max || null
  const score = max ? sum.score : null
  // keep the best try; while a try is going on its own score shows only when it beats the kept one
  const better = !old || (max != null && (!old.maxScore || old.score == null || (score ?? 0) / max >= old.score / old.maxScore))
  const details = detailsOf(iv, rows, studentId) as unknown as Prisma.InputJsonValue
  // a try counts once, when this answer finishes it
  const becameDone = sum.completed && !wasDone
  await prisma.h5PResult.upsert({
    where: key,
    create: { blockId: block.id, sessionId: block.sessionId, classSectionId: groupId, studentId, score, maxScore: max, completed: sum.completed, attempts: sum.completed ? 1 : 0, details },
    update: { ...(better ? { score, maxScore: max, details } : {}), ...(sum.completed ? { completed: true } : {}), ...(becameDone ? { attempts: { increment: 1 } } : {}) },
  })
  if (sum.completed) {
    await prisma.lessonProgress.upsert({
      where: { studentId_blockId: { studentId, blockId: block.id } },
      create: { studentId, blockId: block.id, sessionId: block.sessionId, classSectionId: groupId },
      update: {},
    })
    ;(await import('@/lib/nova/learning')).novaLesson(studentId, groupId, block.id, true) // S2050
  }
  return sum
}

/** an exam's summary: which questions are answered, never how */
const quiet = (s: ReturnType<typeof summarize>) => ({ ...s, score: 0, max: 0, percent: null, rightFirst: 0 })

/** S2771: the video's part of the exam mark; also writes its H5PResult (the instructor sees every question). */
export async function examVideoMark(blockId: string, studentId: string, groupId: string) {
  const b = await loadVideo(blockId)
  if (!b) return null
  const s = await refreshResult(workInteractive(b.iv, 'EXAM'), b, studentId, groupId)
  return s.max ? { score: s.score, max: s.max } : null
}

export interface AnswerInput { groupId?: string | null; blockId: string; itemId: string; answer?: Answer; hint?: boolean }

/** Grades one answer; a student's answer is saved and the video's result updated. */
export async function answerItem(user: User, input: AnswerInput) {
  const w = await who(user, input.blockId, input.groupId ?? null)
  if (!w.ok) return w
  const item = w.block.iv.items.find((i) => i.id === input.itemId && i.kind === 'QUESTION')
  if (!item) return fail('NOT_FOUND', 'Question not found')
  const seed = w.studentId ?? 'preview'
  // S104: the hint — this question then counts half (asked before answering; nothing else is shown)
  if (input.hint) {
    if ((!item.hintEn && !item.hintAr) || item.hintOff || !w.block.iv.hintsOn) return fail('NOT_FOUND', 'No hint for this question')
    if (!w.preview && w.studentId) {
      const key = { blockId_studentId_classSectionId_itemId: { blockId: input.blockId, studentId: w.studentId, classSectionId: input.groupId!, itemId: item.id } }
      const had = await prisma.videoAnswer.findUnique({ where: key })
      if (!had) await prisma.videoAnswer.create({ data: { blockId: input.blockId, classSectionId: input.groupId!, studentId: w.studentId, itemId: item.id, tries: 0, hintUsed: true, maxPoints: item.points } })
      else if (had.tries === 0) await prisma.videoAnswer.update({ where: key, data: { hintUsed: true } })
    }
    return { ok: true as const, value: { hint: both(item.hintEn, item.hintAr) } }
  }
  if (!hasAnswer(item, input.answer)) return fail('VALIDATION_ERROR', 'Answer the question first · جاوب الأول')
  // S107: an HTML question graded by the file's own option buttons uses the key kept on the server
  const extra = item.qtype === 'HTML' && item.htmlRule === 'KEY' && item.htmlFile ? { htmlKey: await (await import('@/lib/h5p/engine')).fileKey(item.htmlFile.fileId) } : {}
  const g = gradeItem(item, input.answer, undefined, seed, extra)
  const gEn = gradeItem(item, input.answer, (en, ar) => en || ar, seed, extra)
  const showRight = w.block.iv.showAnswer && g.correct === false && item.onWrong === 'CONTINUE'
  const reply = {
    correct: g.correct,
    onWrong: item.onWrong,
    rewindTo: item.onWrong === 'REWIND' ? item.rewindTo : null,
    // the explanation comes after a right answer, or once the question is settled («go on»)
    explain: g.correct !== false || item.onWrong === 'CONTINUE' ? both(item.explainEn, item.explainAr) : null,
    right: showRight ? both(gEn.rightText, g.rightText) : null,
  }
  if (w.preview || !w.studentId) return { ok: true as const, value: { ...reply, preview: true, summary: null } }
  const groupId = input.groupId!
  const key = { blockId_studentId_classSectionId_itemId: { blockId: input.blockId, studentId: w.studentId, classSectionId: groupId, itemId: item.id } }
  const old = await prisma.videoAnswer.findUnique({ where: key })
  const before = await prisma.videoAnswer.findMany({ where: { blockId: input.blockId, studentId: w.studentId, classSectionId: groupId } })
  // S2771: one answer per question in an exam; nothing tells him if it was right
  if (w.exam) {
    if (!old) await prisma.videoAnswer.create({ data: { blockId: input.blockId, classSectionId: groupId, studentId: w.studentId, itemId: item.id, answer: input.answer as Prisma.InputJsonValue, correct: g.correct, firstCorrect: g.correct === true, points: g.points, maxPoints: g.max } }).catch((e: { code?: string }) => { if (e.code !== 'P2002') throw e })
    const rows = await prisma.videoAnswer.findMany({ where: { blockId: input.blockId, studentId: w.studentId, classSectionId: groupId } })
    return { ok: true as const, value: { correct: null, exam: true, onWrong: 'CONTINUE' as const, rewindTo: null, explain: null, right: null, preview: false, summary: quiet(summarize(w.block.iv, rows.map(stored))) } }
  }
  const wasDone = summarize(w.block.iv, before.map(stored)).completed
  // the score is the FIRST try's (half after the hint); later tries are for learning (correct follows the latest answer)
  if (old && old.tries === 0) await prisma.videoAnswer.update({ where: key, data: { answer: input.answer as Prisma.InputJsonValue, correct: g.correct, firstCorrect: g.correct === true, points: g.correct === true ? Math.round(g.points * ((item.hintKeepPct ?? w.block.iv.hintKeepPct ?? 50) / 100) * 100) / 100 : 0, maxPoints: g.max, tries: 1 } })
  else if (old) await prisma.videoAnswer.update({ where: key, data: { answer: input.answer as Prisma.InputJsonValue, correct: g.correct, tries: { increment: 1 } } })
  else await prisma.videoAnswer.create({ data: { blockId: input.blockId, classSectionId: groupId, studentId: w.studentId, itemId: item.id, answer: input.answer as Prisma.InputJsonValue, correct: g.correct, firstCorrect: g.correct === true, points: g.points, maxPoints: g.max, tries: 1 } })
  const summary = await refreshResult(w.block.iv, w.block, w.studentId, groupId, wasDone)
  return { ok: true as const, value: { ...reply, preview: false, summary } }
}

/** The student's own answers (to resume: settled questions are not asked again) + the end summary. */
export async function myAnswers(user: User, blockId: string, groupId: string | null) {
  const w = await who(user, blockId, groupId)
  if (!w.ok) return w
  if (!w.studentId) return { ok: true as const, value: { answers: [], summary: null, best: null } }
  const rows = await prisma.videoAnswer.findMany({ where: { blockId, studentId: w.studentId, classSectionId: groupId! } })
  const sum = summarize(w.block.iv, rows.map(stored))
  if (w.exam) return { ok: true as const, value: { summary: quiet(sum), builds: [], best: null, answers: [] } }
  const best = await prisma.h5PResult.findUnique({ where: { blockId_studentId_classSectionId: { blockId, studentId: w.studentId, classSectionId: groupId! } }, select: { score: true, maxScore: true, completed: true } })
  return {
    ok: true as const,
    value: {
      summary: sum,
      // item 7: the «build it» photos of this video (waiting / approved / send again + the instructor's note)
      builds: (await prisma.buildPhoto.findMany({ where: { blockId, studentId: w.studentId, classSectionId: groupId! }, select: { id: true, itemId: true, status: true, note: true }, orderBy: { createdAt: 'desc' } })).filter((b, n, all) => all.findIndex((x) => x.itemId === b.itemId) === n),
      best: best && best.maxScore ? { score: best.score, maxScore: best.maxScore, percent: best.score != null ? Math.round((best.score / best.maxScore) * 1000) / 10 : null } : null,
      // «my answers»: what he answered and whether it was right; the right answer + explanation once settled
      answers: w.block.iv.items.filter((i) => i.kind === 'QUESTION').flatMap((i) => {
        const r = rows.find((x) => x.itemId === i.id)
        if (!r || r.tries < 1) return []
        const seed = w.studentId!
        const g = gradeItem(i, r.answer as Answer, (en, ar) => ar || en, seed), gEn = gradeItem(i, r.answer as Answer, (en, ar) => en || ar, seed)
        const settled = sum.settledIds.includes(i.id)
        return [{ itemId: i.id, at: i.at, question: qText(i, seed), hintUsed: r.hintUsed, answer: both(gEn.answerText, g.answerText), correct: r.correct, firstCorrect: r.firstCorrect, tries: r.tries, settled, right: settled && w.block.iv.showAnswer ? both(gEn.rightText, g.rightText) : null, explain: settled ? both(i.explainEn, i.explainAr) : null }]
      }),
    },
  }
}

/** «Try again»: the answers of this try are cleared (the best score stays). */
export async function resetAnswers(user: User, blockId: string, groupId: string | null) {
  const w = await who(user, blockId, groupId)
  if (!w.ok) return w
  if (!w.studentId) return { ok: true as const, value: null }
  if (w.exam) return fail('EXAM_RUNNING', 'One try only in an exam · الامتحان محاولة واحدة')
  // item 7: a «build it» photo stays (the instructor already looked at it / will look at it)
  const builds = w.block.iv.items.filter((i) => i.qtype === 'BUILD').map((i) => i.id)
  await prisma.videoAnswer.deleteMany({ where: { blockId, studentId: w.studentId, classSectionId: groupId!, ...(builds.length && { itemId: { notIn: builds } }) } })
  return { ok: true as const, value: null }
}

/** Item 7: the video's total again after an instructor approved / refused a «build it» photo. */
export async function refreshVideoResult(blockId: string, studentId: string, groupId: string) {
  const b = await loadVideo(blockId)
  if (!b) return null
  const r = await refreshResult(b.iv, b, studentId, groupId, true)
  await (await import('@/lib/exam/engine')).remarkExam(studentId, b.sessionId, groupId)
  return r
}
