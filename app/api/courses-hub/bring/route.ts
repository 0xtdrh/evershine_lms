/**
 * S2403 «what to bring» per track / course / level / session (owner 23/12).
 * GET ?kind=TRACK|COURSE&id= — the notes of that course (anyone who may open the courses page).
 * PUT { scope, refId, sessionNo, textAr, textEn } — write one note; empty texts remove it (class_sections:update or curriculum:update).
 */
import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { hubUser } from '@/lib/courses/hub-http'
import { bringSaveSchema } from '@/lib/bring/rules'
import { BringError, notesOf, saveNote } from '@/lib/bring/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const u = await hubUser()
  if ('error' in u) return u.error
  const q = request.nextUrl.searchParams
  const kind = q.get('kind')
  const id = q.get('id') ?? ''
  if ((kind !== 'TRACK' && kind !== 'COURSE') || !id) return errors.badRequest('kind and id · النوع والرقم')
  return successResponse(await notesOf(kind, id))
}

export async function PUT(request: NextRequest) {
  const u = await hubUser()
  if ('error' in u) return u.error
  const role = u.user.role as Role
  if (!checkPermission(role, 'class_sections', 'update') && !checkPermission(role, 'curriculum', 'update')) return errors.forbidden()
  const parsed = bringSaveSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    return successResponse(await saveNote(parsed.data, u.user.id))
  } catch (e) {
    if (e instanceof BringError) return errorResponse(e.code, e.message, e.status)
    return errors.internal()
  }
}
