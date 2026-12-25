/** S2465 (2-هـ): at the desk, before booking: «with them the group is 4 of 5». GET ?add= children being put in. Numbers of children only, never money. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { groupLoss } from '@/lib/loss/engine'

export const dynamic = 'force-dynamic'
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'family_accounts', 'create')
  if (denied) return denied
  const add = Math.min(10, Math.max(0, Math.round(Number(req.nextUrl.searchParams.get('add')) || 0))), user = { id: session.user.id, role: session.user.role as string }, { id } = await params
  try {
    const now = await groupLoss(user, id)
    if (!now) return errors.notFound('Group')
    const then = add ? await groupLoss(user, id, { students: now.students + add }) : now
    return successResponse({ now: now.students, then: now.students + add, needs: now.breakEven, flag: then?.flag ?? 'NONE' })
  } catch (e) { console.error('[fill-line]', e); return errors.internal() }
}
