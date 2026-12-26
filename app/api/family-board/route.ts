/** 2-هـ (S2069): GET the families that need us now, one row each (contact_logs:read or crm:read; every source by its own permission). */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestPlaces } from '@/lib/places/server'
import { followBoard } from '@/lib/family/follow-board'

export const dynamic = 'force-dynamic'
export async function GET(_r: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'contact_logs', 'read')
  if (denied && requirePermission(session.user.role as Role, 'crm', 'read')) return denied
  const user = { id: session.user.id, role: session.user.role as string }
  try { return successResponse(await followBoard(user, await requestPlaces(user))) } catch (e) { console.error('[family-board]', e); return errors.internal() }
}
