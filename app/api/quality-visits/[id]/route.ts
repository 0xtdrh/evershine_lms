/** One quality visit: PATCH = write what was seen · DELETE = drop a planned one. */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { staffFail } from '@/lib/staff/http'
import { dropVisit, writeVisit } from '@/lib/quality/engine'
import { writeVisitSchema } from '@/lib/quality/rules'

type Ctx = { params: Promise<{ id: string }> }
export async function PATCH(req: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'education_stats', 'approve')
  if (denied) return denied
  const v = writeVisitSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await writeVisit({ id: session.user.id, role: session.user.role as string }, (await params).id, v.data)) } catch (e) { return staffFail(e) }
}
export async function DELETE(_req: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'education_stats', 'approve')
  if (denied) return denied
  try { return successResponse(await dropVisit({ id: session.user.id, role: session.user.role as string }, (await params).id)) } catch (e) { return staffFail(e) }
}
