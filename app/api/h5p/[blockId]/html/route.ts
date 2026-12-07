/**
 * S84 (owner 29/11): GET /api/h5p/[blockId]/html?g=<groupId> — the instructor's HTML file, shown inside a sandboxed frame
 * of the lesson. Same access as H5P (student with the lesson open, staff preview). The file comes from private storage on
 * the server (never a direct link), gets a small bridge (TechNova.done) and a strict policy: no network, no access to our
 * site; Google fonts only. lib/h5p/html.ts. The file itself is in LessonHtmlFile (gzip).
 */

import { auth } from '@/lib/auth'
import { errors } from '@/lib/api-response'
import { playAccess } from '@/lib/h5p/engine'
import { gunzipSync } from 'zlib'
import { prisma } from '@/lib/prisma'
import { HTML_BLOCK_CSP, injectBridge, MAX_HTML_BYTES } from '@/lib/h5p/html'

export const dynamic = 'force-dynamic'
const page = (msg: string, status: number) => new Response(`<!doctype html><meta charset="utf-8"><p style="font:14px sans-serif;color:#b91c1c;padding:12px">${msg.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': HTML_BLOCK_CSP } })

export async function GET(request: Request, { params }: { params: Promise<{ blockId: string }> }) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const { blockId } = await params
  const groupId = new URL(request.url).searchParams.get('g')
  const a = await playAccess({ id: session.user.id, role: session.user.role }, blockId, groupId)
  if (!a.ok || !a.publicId) return page(a.message ?? 'Not allowed', a.code === 'NOT_FOUND' ? 404 : 403)
  let html: string
  let version = ''
  try {
    // S84: the file lives gzip-compressed in the database (LessonHtmlFile); never a direct link
    const f = await prisma.lessonHtmlFile.findUnique({ where: { id: a.publicId }, select: { gz: true, bytes: true, sha256: true } })
    if (!f) return page('The file was not found. Upload it again.', 404)
    if (f.bytes > MAX_HTML_BYTES) return page('The file is too big (10 MB at most). · الملف كبير (10 ميجا بالكتير).', 413)
    html = gunzipSync(Buffer.from(f.gz)).toString('utf8')
    version = f.sha256.slice(0, 16) // S92: a new upload = a new version (saved progress of the old one is offered to the file)
  } catch {
    return page('The file could not be opened.', 500)
  }
  // S100: the first time a student opens it is kept (a «done» seconds later is flagged)
  if (a.studentId && groupId) await prisma.lessonState.upsert({ where: { studentId_blockId_classSectionId: { studentId: a.studentId, blockId, classSectionId: groupId } }, create: { studentId: a.studentId, blockId, classSectionId: groupId }, update: {} }).catch(() => null)
  // S98: «student» = saved + instructor notes hidden; «preview» = staff, nothing saved
  // S108: a student never gets the right / wrong marks of the option buttons (the server checks each tap)
  if (a.studentId) html = (await import('@/lib/h5p/html-key')).hideKeys(html)
  return new Response(injectBridge(html, blockId, { mode: a.studentId ? 'student' : 'preview', version }), {
    headers: {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'private, no-store',
      'X-Frame-Options': 'SAMEORIGIN',
      'Content-Security-Policy': HTML_BLOCK_CSP,
      'Referrer-Policy': 'no-referrer',
    },
  })
}
