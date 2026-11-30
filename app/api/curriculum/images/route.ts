/**
 * Batch 3 (owner 30/11): POST — upload a picture for a question (the request body IS the picture; header x-file-name).
 * Curriculum editors only. PNG / JPEG / WEBP / GIF up to 3 MB, kept in LessonImage (the same picture twice = one row).
 * Returns { id, url } — the url is used as the question's picture.
 */

import { createHash } from 'crypto'
import { successResponse, errors } from '@/lib/api-response'
import { curriculumViewer } from '@/lib/curriculum/api'
import { prisma } from '@/lib/prisma'

export const MAX_IMAGE_BYTES = 3 * 1024 * 1024
/** the real kind of picture, from its first bytes (never trust the name or the header) */
function kindOf(b: Buffer): string | null {
  if (b.length > 8 && b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return 'image/png'
  if (b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return 'image/jpeg'
  if (b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP') return 'image/webp'
  if (b.length > 6 && b.toString('ascii', 0, 4) === 'GIF8') return 'image/gif'
  return null
}

export async function POST(request: Request) {
  const { v, err } = await curriculumViewer()
  if (err) return err
  if (!v!.canEdit && !v!.canApprove) return errors.forbidden('You cannot change the curriculum')
  const len = Number(request.headers.get('content-length') ?? 0)
  if (len > MAX_IMAGE_BYTES) return errors.badRequest('The picture is too big (3 MB at most) · الصورة كبيرة (3 ميجا بالكتير)')
  const buf = Buffer.from(await request.arrayBuffer())
  if (!buf.length) return errors.badRequest('No picture')
  if (buf.length > MAX_IMAGE_BYTES) return errors.badRequest('The picture is too big (3 MB at most) · الصورة كبيرة (3 ميجا بالكتير)')
  const mime = kindOf(buf)
  if (!mime) return errors.badRequest('Only PNG, JPEG, WEBP or GIF pictures · صور PNG أو JPEG أو WEBP أو GIF بس')
  const sha256 = createHash('sha256').update(buf).digest('hex')
  const name = decodeURIComponent(request.headers.get('x-file-name') ?? 'picture').slice(0, 200)
  const old = await prisma.lessonImage.findFirst({ where: { sha256 }, select: { id: true } })
  const id = old?.id ?? (await prisma.lessonImage.create({ data: { name, mime, bytes: buf.length, data: buf, sha256, createdById: v!.userId }, select: { id: true } })).id
  return successResponse({ id, url: `/api/curriculum/images/${id}`, bytes: buf.length })
}
