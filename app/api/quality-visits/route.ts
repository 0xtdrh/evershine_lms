/** S2686 quality visits: GET board · POST plan one · PUT how often (0 = never remind). education_stats:approve, own places. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { staffFail } from '@/lib/staff/http'
import { planVisit, qualitySettings, saveQualitySettings, visitsBoard } from '@/lib/quality/engine'
import { planVisitSchema } from '@/lib/quality/rules'

export const dynamic = 'force-dynamic'
async function gate() {
  const { session, error } = await requireSession()
  if (error || !session) return { err: error! }
  const denied = requirePermission(session.user.role, 'education_stats', 'approve')
  return denied ? { err: denied } : { user: { id: session.user.id, role: session.user.role as string } }
}
export async function GET() {
  const g = await gate()
  if (g.err) return g.err
  try { return successResponse(await visitsBoard(g.user)) } catch (e) { return staffFail(e) }
}
export async function POST(req: NextRequest) {
  const g = await gate()
  if (g.err) return g.err
  const v = planVisitSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return createdResponse(await planVisit(g.user, v.data)) } catch (e) { return staffFail(e) }
}
export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role, 'education_stats', 'update')
  if (denied) return denied
  const v = z.object({ everyMonths: z.number().int().min(0).max(12) }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  await saveQualitySettings({ everyMonths: v.data.everyMonths }, session.user.id)
  return successResponse(await qualitySettings())
}
