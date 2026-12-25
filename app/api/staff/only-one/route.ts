/** S2730: what stops when one person is away. account_management:update, inside your places. */
import { successResponse } from '@/lib/api-response'
import { staffFail, staffGate } from '@/lib/staff/http'
import { whatStops } from '@/lib/staff/only-one'

export async function GET() {
  const g = await staffGate('act')
  if (g.err) return g.err
  try { return successResponse(await whatStops(g.user!)) } catch (e) { return staffFail(e) }
}
