/**
 * S84 (owner 29/11): POST — upload an HTML lesson file (the request body IS the file; header x-file-name). curriculum
 * editors only. Kept gzip-compressed in the database (LessonHtmlFile); the same file uploaded twice is stored once.
 * Returns { fileId, name, bytes } for the HTML block.
 */

import { createHash } from 'crypto'
import { gzipSync } from 'zlib'
import { errors, successResponse } from '@/lib/api-response'
import { curriculumViewer } from '@/lib/curriculum/api'
import { prisma } from '@/lib/prisma'
import { checkHtmlFile, MAX_HTML_BYTES } from '@/lib/h5p/html'

export const dynamic = 'force-dynamic'

export async function POST(request: Request) {
  const { v, err } = await curriculumViewer()
  if (err) return err
  if (!v!.canEdit) return errors.forbidden()
  const name = decodeURIComponent(request.headers.get('x-file-name') ?? 'lesson.html').slice(0, 200)
  if (!/\.html?$/i.test(name)) return errors.badRequest('Upload an .html file · ارفع ملف ‎.html‎')
  // the proxy cuts a body over 10 MB without an error: refuse by the declared size before reading (never keep a cut file)
  const declared = Number(request.headers.get('content-length') ?? 0)
  if (declared > MAX_HTML_BYTES) return Response.json({ success: false, error: { code: 'TOO_LARGE', message: 'The file is bigger than 10 MB · الملف أكبر من 10 ميجا' } }, { status: 413 })
  const buf = Buffer.from(await request.arrayBuffer())
  if (!buf.length) return errors.badRequest('The file is empty · الملف فاضي')
  if (buf.length > MAX_HTML_BYTES) return errors.badRequest('The file is bigger than 10 MB · الملف أكبر من 10 ميجا')
  const head = buf.subarray(0, 4000).toString('utf8').toLowerCase()
  if (!/<(!doctype html|html|head|body|div|p|script|style)\b/.test(head)) return errors.badRequest('This does not look like an HTML page · الملف ده مش صفحة HTML')
  const sha256 = createHash('sha256').update(buf).digest('hex')
  const gz = gzipSync(buf, { level: 9 })
  // S91: the check the uploader sees (questions found, size, outside things the frame will block)
  const check = checkHtmlFile(buf.toString('utf8'), buf.length, gz.length)
  const same = await prisma.lessonHtmlFile.findFirst({ where: { sha256 }, select: { id: true, name: true, bytes: true } })
  if (same) return successResponse({ fileId: same.id, name, bytes: same.bytes, check })
  const row = await prisma.lessonHtmlFile.create({ data: { name, bytes: buf.length, sha256, gz, questions: check.questions || null, createdById: v!.userId }, select: { id: true, bytes: true } })
  return successResponse({ fileId: row.id, name, bytes: row.bytes, check })
}
