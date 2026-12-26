/** S2686: candidates. GET = the list (staff_applications:read) · POST = add one by hand (approve). */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { staffFail } from '@/lib/staff/http'
import { addCandidate, board } from '@/lib/hiring/engine'
import { candidateSchema } from '@/lib/hiring/rules'

export const dynamic = 'force-dynamic'
export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'staff_applications', 'read')
  if (denied) return denied
  try { return successResponse(await board()) } catch (e) { return staffFail(e) }
}
export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'staff_applications', 'approve')
  if (denied) return denied
  const v = candidateSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return createdResponse(await addCandidate({ id: session.user.id, role: session.user.role }, v.data)) } catch (e) { return staffFail(e) }
}
