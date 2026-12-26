/**
 * Batch 2 (owner 30/11): GET ?g=<groupId>&b=<blockId>&q=<questionId> — the HTML file of one homework question, for the
 * student whose lesson is open. Closed frame (HTML_BLOCK_CSP, sandbox allow-scripts); never the answer marks.
 */

import { gunzipSync } from 'zlib'
import { prisma } from '@/lib/prisma'
import { HTML_BLOCK_CSP, injectBridge, MAX_HTML_BYTES } from '@/lib/h5p/html'
import { hideKeys } from '@/lib/h5p/html-key'
import { portalLessonViewer } from '@/lib/lms/api'
import { studentLessonAccess } from '@/lib/lms/engine'
import { visibleTo } from '@/lib/curriculum/blocks'
import { quizQuestionSchema } from '@/lib/quizzes/rules'

export const dynamic = 'force-dynamic'
const page = (msg: string, status: number) => new Response(`<!doctype html><meta charset="utf-8"><p style="font:14px sans-serif;color:#b91c1c;padding:12px">${msg.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': HTML_BLOCK_CSP } })

export async function GET(request: Request) {
  const sp = new URL(request.url).searchParams
  const groupId = sp.get('g') ?? '', blockId = sp.get('b') ?? '', qid = sp.get('q') ?? ''
  const { v, err } = await portalLessonViewer(null)
  if (err || !v || v.asParent) return page('Not allowed', 403)
  const b = await prisma.curriculumBlock.findUnique({ where: { id: blockId }, select: { type: true, audience: true, sessionId: true, data: true } })
  if (!b || b.type !== 'ASSIGNMENT' || !visibleTo(b.audience, 'STUDENT')) return page('Not found', 404)
  const access = await studentLessonAccess(v.studentId, groupId, b.sessionId, 'OPEN')
  if (!access.ok) return page('Not allowed', 403)
  const raw = ((b.data as { questions?: unknown[] } | null)?.questions ?? []).find((x) => (x as { id?: string }).id === qid)
  const q = quizQuestionSchema.safeParse(raw)
  if (!q.success || q.data.type !== 'HTML' || !q.data.htmlFile) return page('Question not found', 404)
  const f = await prisma.lessonHtmlFile.findUnique({ where: { id: q.data.htmlFile.fileId }, select: { gz: true, bytes: true, sha256: true } })
  if (!f || f.bytes > MAX_HTML_BYTES) return page('The file was not found.', 404)
  const html = hideKeys(gunzipSync(Buffer.from(f.gz)).toString('utf8'))
  return new Response(injectBridge(html, `${blockId}:${qid}`, { mode: 'student', version: f.sha256.slice(0, 16) }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': HTML_BLOCK_CSP, 'Referrer-Policy': 'no-referrer' },
  })
}
