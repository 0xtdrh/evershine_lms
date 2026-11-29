/** X01: GET ?keep=&dup= — what a merge would move, clash and what stops it (student_merge:read or create). */

import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { previewMerge } from '@/lib/students/merge'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const keep = req.nextUrl.searchParams.get('keep') ?? '', dup = req.nextUrl.searchParams.get('dup') ?? ''
  const r = await previewMerge(session.user, keep, dup)
  if (!r.ok) return r.status === 403 ? errors.forbidden() : r.status === 404 ? errors.notFound('Student') : errors.badRequest(r.message ?? '')
  return successResponse(r.value)
}
