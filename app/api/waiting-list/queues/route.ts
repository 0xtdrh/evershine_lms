/** GET ?campusId=&subjectId= → every queue in this person's places; ?key= → one queue with its children and groups with room. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestPlaces } from '@/lib/places/server'
import { oneQueue, queues } from '@/lib/waiting/queues'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'waiting_list', 'read')
  if (denied) return denied
  const sp = request.nextUrl.searchParams
  const places = await requestPlaces(session.user, sp.get('campusId') || null)
  const key = sp.get('key')
  if (!key) return successResponse(await queues(places, sp.get('subjectId') || undefined))
  const q = await oneQueue(places, key)
  return q ? successResponse(q) : errors.notFound('Queue')
}
