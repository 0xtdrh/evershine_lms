/**
 * S1917: the library of the games tool. GET ?kind=IMAGE|VOICE (nova_daily:read) · POST ?kind=&name= with the file as the body
 * (nova_daily:create): the kind is read from the bytes, small files only, kept in our own database.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { MAX_VOICE, checkMedia, type MediaKind } from '@/lib/daily/media-rules'

const kindOf = (req: NextRequest): MediaKind => (req.nextUrl.searchParams.get('kind') === 'VOICE' ? 'VOICE' : 'IMAGE')

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'read')) return errors.forbidden()
  return successResponse(await prisma.dailyMedia.findMany({ where: { kind: kindOf(req) }, select: { id: true, name: true, size: true, createdAt: true }, orderBy: { createdAt: 'desc' }, take: 300 }))
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session.user.role, 'nova_daily', 'create')) return errors.forbidden()
  if (Number(req.headers.get('content-length') ?? 0) > MAX_VOICE + 1000) return errors.badRequest('The file is too big · الملف كبير')
  const kind = kindOf(req), bytes = Buffer.from(await req.arrayBuffer())
  const c = checkMedia(kind, bytes)
  if (c.ok === false) return errors.badRequest(c.error)
  const name = (req.nextUrl.searchParams.get('name') ?? '').trim().slice(0, 120) || (kind === 'IMAGE' ? 'صورة' : 'صوت')
  const m = await prisma.dailyMedia.create({ data: { kind, name, mime: c.mime, size: bytes.length, data: bytes, createdById: session.user.id }, select: { id: true, name: true } })
  return createdResponse(m)
}
