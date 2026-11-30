/**
 * S107 (owner 30/11): GET ?a=<attemptId>&q=<questionId> — the HTML file of one quiz question, for the student's own
 * running try. Closed frame (HTML_BLOCK_CSP, sandbox allow-scripts); the student never gets the answer marks.
 */

import { gunzipSync } from 'zlib'
import { prisma } from '@/lib/prisma'
import { HTML_BLOCK_CSP, injectBridge, MAX_HTML_BYTES } from '@/lib/h5p/html'
import { hideKeys } from '@/lib/h5p/html-key'
import { portalLessonViewer } from '@/lib/lms/api'
import type { QuizQuestion } from '@/lib/quizzes/rules'

export const dynamic = 'force-dynamic'
const page = (msg: string, status: number) => new Response(`<!doctype html><meta charset="utf-8"><p style="font:14px sans-serif;color:#b91c1c;padding:12px">${msg.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': HTML_BLOCK_CSP } })

export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const attemptId = q.get('a') ?? '', qid = q.get('q') ?? ''
  const { v, err } = await portalLessonViewer(null)
  if (err || !v || v.asParent) return page('Not allowed', 403)
  const a = await prisma.quizAttempt.findUnique({ where: { id: attemptId }, select: { studentId: true, status: true, questions: true } })
  if (!a || a.studentId !== v.studentId || a.status !== 'IN_PROGRESS') return page('Not allowed', 403)
  const item = ((a.questions as unknown as QuizQuestion[]) ?? []).find((x) => x.id === qid && x.type === 'HTML')
  if (!item?.htmlFile) return page('Question not found', 404)
  const f = await prisma.lessonHtmlFile.findUnique({ where: { id: item.htmlFile.fileId }, select: { gz: true, bytes: true, sha256: true } })
  if (!f || f.bytes > MAX_HTML_BYTES) return page('The file was not found.', 404)
  const html = hideKeys(gunzipSync(Buffer.from(f.gz)).toString('utf8'))
  return new Response(injectBridge(html, `${attemptId}:${qid}`, { mode: 'student', version: f.sha256.slice(0, 16) }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': HTML_BLOCK_CSP, 'Referrer-Policy': 'no-referrer' },
  })
}
