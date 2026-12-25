/** S2402: the album routes — a signed-in person, and the errors in the reader's words. */
import { NextResponse } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { AlbumError } from './engine'

/** Staff who see session reports see the album; the places and groups are checked in the engine. */
export async function albumStaff() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error!, user: null }
  if (!checkPermission(session.user.role as never, 'session_reports', 'read')) return { error: errors.forbidden(), user: null }
  return { error: null, user: { id: session.user.id, role: String(session.user.role) } }
}

export function failed(e: unknown): NextResponse {
  if (e instanceof AlbumError) return errorResponse(e.code, e.message, e.status)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[ALBUM]', e)
  return errors.internal()
}
