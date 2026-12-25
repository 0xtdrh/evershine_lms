/** S2686: PATCH one candidate — MOVE to a step (with what was said) or HIRE (Super Admin: opens the account with the same file). */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { staffFail } from '@/lib/staff/http'
import { hire, moveCandidate } from '@/lib/hiring/engine'
import { hireSchema, moveSchema } from '@/lib/hiring/rules'
import { z } from 'zod'

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'staff_applications', 'approve')
  if (denied) return denied
  const v = z.discriminatedUnion('action', [moveSchema, hireSchema]).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const by = { id: session.user.id, role: session.user.role as string }, { id } = await params
  try {
    return successResponse(v.data.action === 'MOVE' ? await moveCandidate(by, id, v.data) : await hire(by, id, v.data, { origin: req.nextUrl.origin, cookie: req.headers.get('cookie') ?? '' }))
  } catch (e) { return staffFail(e) }
}
