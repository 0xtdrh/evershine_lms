/** S2729: what one more student leaves (last finished month), for the «before you hire» calculator. Company money: approvers only. */
import { successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/payroll/http'
import { marginPerStudent } from '@/lib/payroll/engine'

export async function GET() {
  const g = await gate('approve')
  if (g.error) return g.error
  try { return successResponse(await marginPerStudent()) } catch (e) { return failure(e) }
}
