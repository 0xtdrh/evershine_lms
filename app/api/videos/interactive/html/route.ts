/**
 * S107 (owner 30/11): GET ?b=<blockId>&i=<itemId>&g=<groupId> — the HTML file of one question inside an interactive video.
 * Same closed frame as HTML lessons (HTML_BLOCK_CSP, sandbox allow-scripts); a student never gets the answer marks.
 */

import { gunzipSync } from 'zlib'
import { auth } from '@/lib/auth'
import { errors } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { HTML_BLOCK_CSP, injectBridge, MAX_HTML_BYTES } from '@/lib/h5p/html'
import { hideKeys } from '@/lib/h5p/html-key'
import { who } from '@/lib/videos/interactive-engine'

export const dynamic = 'force-dynamic'
const page = (msg: string, status: number) => new Response(`<!doctype html><meta charset="utf-8"><p style="font:14px sans-serif;color:#b91c1c;padding:12px">${msg.replace(/[<>&"']/g, (c) => `&#${c.charCodeAt(0)};`)}</p>`, { status, headers: { 'Content-Type': 'text/html; charset=utf-8', 'Content-Security-Policy': HTML_BLOCK_CSP } })

export async function GET(request: Request) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const q = new URL(request.url).searchParams
  const blockId = q.get('b') ?? '', itemId = q.get('i') ?? ''
  const w = await who({ id: session.user.id, role: session.user.role }, blockId, q.get('g'))
  if (!w.ok) { const f = w as { code: string; message: string }; return page(f.message, f.code === 'NOT_FOUND' ? 404 : 403) }
  const item = w.block.iv.items.find((x) => x.id === itemId && x.qtype === 'HTML')
  if (!item?.htmlFile) return page('Question not found', 404)
  const f = await prisma.lessonHtmlFile.findUnique({ where: { id: item.htmlFile.fileId }, select: { gz: true, bytes: true, sha256: true } })
  if (!f || f.bytes > MAX_HTML_BYTES) return page('The file was not found.', 404)
  let html = gunzipSync(Buffer.from(f.gz)).toString('utf8')
  if (!w.preview) html = hideKeys(html)
  return new Response(injectBridge(html, `${blockId}:${itemId}`, { mode: w.preview ? 'preview' : 'student', version: f.sha256.slice(0, 16) }), {
    headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'private, no-store', 'X-Frame-Options': 'SAMEORIGIN', 'Content-Security-Policy': HTML_BLOCK_CSP, 'Referrer-Policy': 'no-referrer' },
  })
}
