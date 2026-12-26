/**
 * L5 H5P activities (owner 2026-10-11). Server-only.
 * - Who may play: a student whose lesson is open in that group (module `lms` on); staff who read the curriculum
 *   (preview). Parents do not open lesson content.
 * - The player runs in a sandboxed frame; its score comes back through the parent page → POST /api/h5p/result.
 *   Best score kept; "completed" ticks the lesson item. Results feed the session report, skills and the task score.
 */

import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { checkPermission } from '@/lib/rbac'
import { isModuleOn } from '@/lib/platform/settings'
import { visibleTo } from '@/lib/curriculum/blocks'
import { workOf } from '@/lib/exam/engine'
import { groupLessons, studentLessonAccess } from '@/lib/lms/engine'

type User = { id: string; role: string }
export interface PlayAccess { ok: boolean; code?: string; message?: string; viewer?: string; publicId?: string; studentId?: string }

async function loadBlock(blockId: string) {
  const b = await prisma.curriculumBlock.findUnique({ where: { id: blockId }, select: { id: true, type: true, sessionId: true, audience: true, data: true } })
  if (!b || (b.type !== 'H5P' && b.type !== 'HTML')) return null // S84: an HTML file is played the same way
  // S84: the HTML file lives in LessonHtmlFile (its id plays the part of the package link)
  const publicId = b.type === 'HTML' ? (b.data as { fileId?: string } | null)?.fileId : (b.data as { media?: { publicId?: string } } | null)?.media?.publicId
  return publicId ? { ...b, publicId } : null
}

export async function playAccess(user: User, blockId: string, groupId: string | null): Promise<PlayAccess> {
  const b = await loadBlock(blockId)
  if (!b) return { ok: false, code: 'NOT_FOUND', message: 'Activity not found' }
  const role = user.role as Role
  if (role === 'STUDENT') {
    if (!groupId) return { ok: false, code: 'NOT_FOUND', message: 'Group missing' }
    if (!(await isModuleOn('lms'))) return { ok: false, code: 'MODULE_OFF', message: 'Lessons are not switched on' }
    const s = await prisma.student.findFirst({ where: { userId: user.id }, select: { id: true } })
    if (!s || !visibleTo(b.audience, 'STUDENT')) return { ok: false, code: 'FORBIDDEN', message: 'Not allowed' }
    const a = await studentLessonAccess(s.id, groupId, b.sessionId)
    if (!a.ok) return { ok: false, code: a.code, message: a.message }
    return { ok: true, viewer: `S-${s.id}-${groupId}`, publicId: b.publicId, studentId: s.id }
  }
  if (role === 'PARENT' || role === 'GUARDIAN') return { ok: false, code: 'FORBIDDEN', message: 'Activities are played by the student' }
  if (!checkPermission(role, 'curriculum', 'read')) return { ok: false, code: 'FORBIDDEN', message: 'Not allowed' }
  const guide = await (await import('@/lib/guide-access/engine')).guideFor({ id: user.id, role }, b.sessionId)
  if (guide && !guide.open) return { ok: false, code: 'GUIDE_CLOSED', message: 'This guide is not open now · الدليل ده مش مفتوح دلوقتي' }
  return { ok: true, viewer: `U-${user.id}`, publicId: b.publicId }
}

/** The package link a token may read (token viewer must still match the block). */
export async function packageIdFor(blockId: string) {
  return (await loadBlock(blockId))?.publicId ?? null
}

// ── S108 (owner 30/11): the answer key of an HTML file stays on the server ─────────────────────────────────────
const keyCache = new Map<string, { at: number; key: import('./html-key').KeyOption[] }>()
/** the options of a file (read once from the stored file; kept 10 minutes) */
export async function fileKey(fileId: string) {
  const hit = keyCache.get(fileId)
  if (hit && Date.now() - hit.at < 600_000) return hit.key
  const f = await prisma.lessonHtmlFile.findUnique({ where: { id: fileId }, select: { gz: true } })
  if (!f) return []
  const { gunzipSync } = await import('zlib')
  const { keyOf } = await import('./html-key')
  const key = keyOf(gunzipSync(Buffer.from(f.gz)).toString('utf8'))
  keyCache.set(fileId, { at: Date.now(), key })
  if (keyCache.size > 200) keyCache.delete(keyCache.keys().next().value!)
  return key
}

/**
 * A student tapped option `k`: the FIRST answer of its question is kept (that is what counts), then the verdict and the
 * right option(s) are sent back so the file can colour them. Stored in VideoAnswer (itemId «html:<question>»).
 */
export async function checkHtmlOption(user: User, input: { groupId: string; blockId: string; k: number; question?: string; answer?: string }) {
  const access = await playAccess(user, input.blockId, input.groupId)
  if (!access.ok || !access.studentId) return { ok: false as const, code: access.code ?? 'FORBIDDEN', message: access.message ?? 'Only the student' }
  const b = await loadBlock(input.blockId)
  if (b?.type !== 'HTML') return { ok: false as const, code: 'NOT_FOUND', message: 'Not an HTML lesson' }
  const { verdict } = await import('./html-key')
  const v = verdict(await fileKey(b.publicId), input.k)
  if (!v) return { ok: false as const, code: 'NOT_FOUND', message: 'Option not found' }
  const key = { blockId_studentId_classSectionId_itemId: { blockId: input.blockId, studentId: access.studentId, classSectionId: input.groupId, itemId: `html:${v.group}`.slice(0, 40) } }
  const shown = { q: String(input.question ?? '').slice(0, 300), a: String(input.answer ?? '').slice(0, 200), k: input.k }
  const old = await prisma.videoAnswer.findUnique({ where: key })
  const exam = (await workOf(b.sessionId)).kind === 'EXAM' // S2771: the first answer stays and nothing is said
  if (old && exam) return { ok: true as const, value: { exam: true, ok: null, right: [], first: false } }
  if (old) await prisma.videoAnswer.update({ where: key, data: { correct: v.ok, tries: { increment: 1 } } })
  else await prisma.videoAnswer.create({ data: { blockId: input.blockId, classSectionId: input.groupId, studentId: access.studentId, itemId: `html:${v.group}`.slice(0, 40), answer: shown, correct: v.ok, firstCorrect: v.ok, points: v.ok ? 1 : 0, maxPoints: 1, tries: 1 } })
  if (exam) return { ok: true as const, value: { exam: true, ok: null, right: [], first: true } }
  return { ok: true as const, value: { ok: v.ok, right: v.right, first: !old } }
}

/** S2771: the file's part of an exam mark (first answer of each question, kept on the server). */
export async function examHtmlMark(blockId: string, studentId: string, groupId: string) {
  const b = await loadBlock(blockId)
  if (b?.type !== 'HTML') return null
  const m = await htmlRows(b.publicId, blockId, studentId, groupId)
  if (!m) return null
  const { cleanAnswers } = await import('./html')
  const data = { score: m.score, maxScore: m.max, completed: true, attempts: 1, details: cleanAnswers(m.details) as never }
  await prisma.h5PResult.upsert({ where: { blockId_studentId_classSectionId: { blockId, studentId, classSectionId: groupId } }, create: { blockId, sessionId: b.sessionId, classSectionId: groupId, studentId, ...data }, update: data })
  return { score: m.score, max: m.max }
}
/** the answers of a file whose key is on the server; null = the file has no key */
async function htmlRows(fileId: string, blockId: string, studentId: string, groupId: string) {
  const key = await fileKey(fileId)
  if (!key.length) return null
  const { keyGroups } = await import('./html-key')
  const groups = keyGroups(key)
  const rows = await prisma.videoAnswer.findMany({ where: { blockId, studentId, classSectionId: groupId, itemId: { startsWith: 'html:' } } })
  return {
    max: groups.length, score: rows.filter((r) => r.firstCorrect).length,
    details: groups.flatMap((g) => {
      const r = rows.find((x) => x.itemId === `html:${g}`.slice(0, 40))
      if (!r) return []
      const s = (r.answer ?? {}) as { q?: string; a?: string }
      return [{ id: g, question: s.q ?? '', answer: s.a ?? '', correct: r.correct === true, firstCorrect: r.firstCorrect, tries: r.tries }]
    }),
  }
}

export interface ResultInput { groupId: string; blockId: string; score?: number | null; maxScore?: number | null; completed?: boolean; details?: unknown }

/** Saves a student's result (best score kept; completion ticks the lesson item). */
/** security review 2 (9/12): the player was opened by this student (kept as a LessonView «H5P»). */
export async function notePlayOpened(userId: string, studentId: string, groupId: string, blockId: string) {
  const b = await loadBlock(blockId)
  if (!b || b.type !== 'H5P') return
  const { logLessonView } = await import('@/lib/lms/engine')
  await logLessonView({ userId, studentId, classSectionId: groupId, sessionId: b.sessionId, blockId, kind: 'H5P' })
}

export async function saveResult(user: User, input: ResultInput): Promise<{ ok: boolean; code?: string; message?: string; score?: number | null; max?: number | null; server?: boolean }> {
  const access = await playAccess(user, input.blockId, input.groupId)
  if (!access.ok || !access.studentId) return { ok: false, code: access.code ?? 'FORBIDDEN', message: access.message ?? 'Only the student saves a result' }
  const b = await loadBlock(input.blockId)
  // S2771: in an exam nothing is saved or shown here — the mark is counted when the exam ends
  if (b && (await workOf(b.sessionId)).kind === 'EXAM') return { ok: true, score: null, max: null, server: true }
  let max = Number.isFinite(input.maxScore) && (input.maxScore as number) > 0 ? Math.min(input.maxScore as number, 10000) : null
  let score = max != null && Number.isFinite(input.score) ? Math.max(0, Math.min(input.score as number, max)) : null
  // S100 (owner 29/11): never trust the page's score blindly — an HTML file's most is the questions found at upload, a
  // score cannot be more than the answers recorded right on the first try, and a «done» seconds after opening is flagged
  let flag: string | null = null
  // S108: a file whose answers are kept on the server is scored by the server (first answer of each question)
  let serverDetails: unknown[] | null = null
  if (b?.type === 'HTML' && access.studentId) {
    const m = await htmlRows(b.publicId, input.blockId, access.studentId, input.groupId)
    if (m) { max = m.max; score = m.score; serverDetails = m.details }
  }
  if (b?.type === 'HTML' && !serverDetails) {
    const { cleanAnswers } = await import('./html')
    const sent = cleanAnswers(input.details)
    const file = await prisma.lessonHtmlFile.findUnique({ where: { id: b.publicId }, select: { questions: true } }).catch(() => null)
    if (file?.questions && file.questions > 0 && max != null && max !== file.questions) { flag = 'MISMATCH'; score = score != null ? Math.round((score / max) * file.questions * 100) / 100 : null; max = file.questions }
    if (score != null && sent.length) { const right = sent.filter((a) => a.firstCorrect).length; if (score > right) { flag = 'MISMATCH'; score = right } }
    const opened = await prisma.lessonState.findUnique({ where: { studentId_blockId_classSectionId: { studentId: access.studentId, blockId: input.blockId, classSectionId: input.groupId } }, select: { createdAt: true } }).catch(() => null)
    if (input.completed && opened && Date.now() - opened.createdAt.getTime() < 15_000 && (sent.length >= 3 || (score ?? 0) > 0)) flag = flag ?? 'FAST'
  }
  // security review 2 (9/12): an H5P package scores itself in the browser — a result with no opening of the player, or a
  // «done» with a score seconds after opening, is flagged (flagged scores never count in level results; the instructor sees it)
  if (b?.type === 'H5P') {
    const opened = await prisma.lessonView.findFirst({ where: { studentId: access.studentId, blockId: input.blockId, kind: 'H5P' }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }).catch(() => null)
    if (!opened) flag = 'NOPLAY'
    else if (input.completed && (score ?? 0) > 0 && Date.now() - opened.createdAt.getTime() < 15_000) flag = 'FAST'
  }
  const key = { blockId_studentId_classSectionId: { blockId: input.blockId, studentId: access.studentId, classSectionId: input.groupId } }
  const old = await prisma.h5PResult.findUnique({ where: key })
  const better = score != null && max != null && (!old?.maxScore || old.score == null || score / max > old.score / old.maxScore)
  // S84: the questions of an HTML file — kept from the first full try, replaced by a better one
  const { cleanAnswers } = await import('./html')
  const details = serverDetails ? cleanAnswers(serverDetails) : cleanAnswers(input.details)
  const keepDetails = details.length && (!old?.details || better) ? { details: details as never } : {}
  await prisma.h5PResult.upsert({
    where: key,
    create: { blockId: input.blockId, sessionId: b!.sessionId, classSectionId: input.groupId, studentId: access.studentId, score, maxScore: max, completed: !!input.completed, attempts: input.completed ? 1 : 0, flag, ...keepDetails },
    update: {
      ...(better ? { score, maxScore: max, flag } : {}),
      ...keepDetails,
      ...(input.completed ? { completed: true, attempts: { increment: 1 } } : {}),
    },
  })
  if (input.completed) {
    await prisma.lessonProgress.upsert({
      where: { studentId_blockId: { studentId: access.studentId, blockId: input.blockId } },
      create: { studentId: access.studentId, blockId: input.blockId, sessionId: b!.sessionId, classSectionId: input.groupId },
      update: {},
    })
    ;(await import('@/lib/nova/learning')).novaLesson(access.studentId, input.groupId, input.blockId) // S2050
  }
  return { ok: true, score, max, server: !!serverDetails }
}

const pctOf = (r: { score: number | null; maxScore: number | null }) => (r.score != null && r.maxScore ? Math.round((r.score / r.maxScore) * 1000) / 10 : null)

/** Staff: every H5P activity of a group with each student's best result. */
export async function groupH5P(groupId: string) {
  const gl = await groupLessons(groupId)
  if (!gl?.edition) return { activities: [], students: [] }
  // S75: interactive videos are listed with the activities (their total lives in H5PResult)
  const { parseInteractive } = await import('@/lib/videos/interactive')
  const blocks = (await prisma.curriculumBlock.findMany({ where: { sessionId: { in: gl.sessions.map((s) => s.id) }, type: { in: ['H5P', 'HTML', 'VIDEO'] } }, orderBy: { order: 'asc' }, select: { id: true, sessionId: true, titleEn: true, titleAr: true, type: true, data: true } }))
    .filter((b) => b.type !== 'VIDEO' || !!parseInteractive((b.data as { interactive?: unknown } | null)?.interactive))
  const [students, rows] = await Promise.all([
    prisma.studentEnrollment.findMany({ where: { classSectionId: groupId, status: 'ACTIVE' }, orderBy: { student: { firstName: 'asc' } }, select: { studentId: true, student: { select: { firstName: true, lastName: true } } } }),
    prisma.h5PResult.findMany({ where: { classSectionId: groupId, blockId: { in: blocks.map((b) => b.id) } } }),
  ])
  return {
    activities: blocks.map((b) => ({
      blockId: b.id, type: b.type, sessionNumber: gl.sessions.find((s) => s.id === b.sessionId)?.number ?? null, titleEn: b.titleEn, titleAr: b.titleAr,
      // S84 / S100: the answers of each question (HTML files) and a flag when the score looks wrong
      results: rows.filter((r) => r.blockId === b.id).map((r) => ({ studentId: r.studentId, percent: pctOf(r), completed: r.completed, attempts: r.attempts, flag: r.flag, answers: Array.isArray(r.details) ? r.details : [] })),
    })),
    students: students.map((s) => ({ id: s.studentId, name: `${s.student.firstName} ${s.student.lastName}`.trim() })),
  }
}

/** One student's H5P results (with %) in some groups, optionally only some lessons. */
export async function studentH5P(studentId: string, groupIds: string[], sessionIds?: string[]) {
  const rows = await prisma.h5PResult.findMany({ where: { studentId, classSectionId: { in: groupIds }, ...(sessionIds ? { sessionId: { in: sessionIds } } : {}) } })
  return rows.map((r) => ({ blockId: r.blockId, sessionId: r.sessionId, score: r.score, maxScore: r.maxScore, percent: pctOf(r), completed: r.completed }))
}

// ── S84-b / S90 (owner 29/11): where the student stopped (resume on any device) ─────────────────────────────

/** Pure: is this a state we keep? JSON object / array, at most 64 KB. */
export function cleanState(v: unknown): { ok: boolean; json?: string; message?: string } {
  if (v === null || v === undefined) return { ok: false, message: 'Nothing to save' }
  if (typeof v !== 'object') return { ok: false, message: 'The state must be an object' }
  let json: string
  try { json = JSON.stringify(v) } catch { return { ok: false, message: 'The state is not JSON' } }
  if (Buffer.byteLength(json, 'utf8') > 64 * 1024) return { ok: false, message: 'The state is bigger than 64 KB' }
  return { ok: true, json }
}

export async function loadState(user: User, blockId: string, groupId: string | null) {
  const a = await playAccess(user, blockId, groupId)
  if (!a.ok) return { ok: false as const, code: a.code, message: a.message }
  if (!a.studentId || !groupId) return { ok: true as const, saved: null, kept: [] as number[] } // staff preview: nothing kept on the server
  const r = await prisma.lessonState.findUnique({ where: { studentId_blockId_classSectionId: { studentId: a.studentId, blockId, classSectionId: groupId } } })
  // an exam opened again shows what he already chose (never if it is right)
  const b = await loadBlock(blockId), exam = b?.type === 'HTML' && (await workOf(b.sessionId)).kind === 'EXAM'
  const rows = exam ? await prisma.videoAnswer.findMany({ where: { blockId, studentId: a.studentId, classSectionId: groupId, itemId: { startsWith: 'html:' } }, select: { answer: true } }) : []
  const kept = rows.flatMap((x) => { const k = (x.answer as { k?: number } | null)?.k; return typeof k === 'number' ? [k] : [] })
  return { ok: true as const, saved: r ? { state: r.state, progress: r.progress, version: r.version, savedAt: r.updatedAt } : null, kept }
}

export async function saveState(user: User, input: { blockId: string; groupId: string; state?: unknown; progress?: number | null; version?: string | null }) {
  const a = await playAccess(user, input.blockId, input.groupId)
  if (!a.ok || !a.studentId) return { ok: false, code: a.code ?? 'FORBIDDEN', message: a.message ?? 'Only the student saves' }
  const data: { state?: never; progress?: number; version?: string | null } = {}
  if (input.state !== undefined) {
    const c = cleanState(input.state)
    if (!c.ok) return { ok: false, code: 'BAD_STATE', message: c.message }
    data.state = JSON.parse(c.json!) as never
    data.version = input.version ? String(input.version).slice(0, 64) : null
  }
  if (typeof input.progress === 'number' && Number.isFinite(input.progress)) data.progress = Math.max(0, Math.min(100, Math.round(input.progress)))
  if (!Object.keys(data).length) return { ok: false, code: 'BAD_STATE', message: 'Nothing to save' }
  const key = { studentId_blockId_classSectionId: { studentId: a.studentId, blockId: input.blockId, classSectionId: input.groupId } }
  await prisma.lessonState.upsert({ where: key, create: { studentId: a.studentId, blockId: input.blockId, classSectionId: input.groupId, ...data }, update: data })
  return { ok: true }
}

export async function clearState(user: User, blockId: string, groupId: string) {
  const a = await playAccess(user, blockId, groupId)
  if (!a.ok || !a.studentId) return { ok: false, code: a.code ?? 'FORBIDDEN', message: a.message ?? 'Only the student' }
  await prisma.lessonState.deleteMany({ where: { studentId: a.studentId, blockId, classSectionId: groupId } })
  // S108: «start again» = a new try (the best score stays in H5PResult)
  await prisma.videoAnswer.deleteMany({ where: { studentId: a.studentId, blockId, classSectionId: groupId, itemId: { startsWith: 'html:' } } })
  return { ok: true }
}
