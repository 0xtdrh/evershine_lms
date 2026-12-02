/**
 * GET /api/owner-board?campusId= — S143: the 10 numbers that matter (business_growth:read). Places follow the person:
 * a branch manager gets his branch only; the owner can pick one branch or the whole company. Also returns the branches the
 * person may pick from.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { loadPlaces, requestPlaces } from '@/lib/places/server'
import { canSeeBusiness } from '@/lib/business/engine'
import { ownerBoard } from '@/lib/owner-board/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const role = normalizeRole(session.user.role)
  if (!role || !canSeeBusiness(role)) return errors.forbidden()
  const user = { id: session.user.id, role }
  try {
    const campusId = request.nextUrl.searchParams.get('campusId') || null
    const [mine, places] = await Promise.all([loadPlaces(user), requestPlaces(user, campusId)])
    const [board, branches] = await Promise.all([
      ownerBoard(user, places),
      prisma.campus.findMany({ where: { isActive: true, ...(mine.all ? {} : { id: { in: mine.campusIds } }) }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    ])
    return successResponse({ ...board, all: places.all, branches, canPickAll: mine.all, canEditTargets: checkPermission(role, 'business_growth', 'update') })
  } catch (e) {
    console.error('[OWNER_BOARD]', e)
    return errors.internal()
  }
}
