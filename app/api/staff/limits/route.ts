/** S2683: the table of approval limits. GET = account_management:update; PUT = Super Admin only (who may say yes to how much). */
import { errors, successResponse } from '@/lib/api-response'
import { limitTable, saveLimits } from '@/lib/approvals/engine'
import { limitsSchema } from '@/lib/approvals/rules'
import { staffGate } from '@/lib/staff/http'

export async function GET() {
  const g = await staffGate('act')
  return g.err ?? successResponse(await limitTable())
}
export async function PUT(req: Request) {
  const g = await staffGate('act')
  if (g.err) return g.err
  if (g.user!.role !== 'SUPER_ADMIN') return errors.forbidden('Only the owner · المالك بس')
  const v = limitsSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  await saveLimits(v.data, g.user!.id)
  return successResponse(v.data)
}
