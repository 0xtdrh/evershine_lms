/** Advances on salaries: list, ask, approve (= handed over) or refuse. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { failure, gate } from '@/lib/payroll/http'
import { advancesList, decideAdvance, writeAdvance } from '@/lib/payroll/engine'
import { advanceSchema } from '@/lib/payroll/rules'

export async function GET() {
  const g = await gate('read')
  if (g.error) return g.error
  try { return successResponse(await advancesList(g.user)) } catch (e) { return failure(e) }
}
async function POST_(req: NextRequest) {
  const g = await gate('create')
  if (g.error) return g.error
  const v = advanceSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const d = v.data
  try { return successResponse(await writeAdvance(g.user, { userId: d.userId, amount: d.amount, months: d.months, startYm: d.startYm, method: d.method, note: d.note ?? null })) } catch (e) { return failure(e) }
}
async function PATCH_(req: NextRequest) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = z.object({ id: z.string().min(1).max(40), ok: z.boolean() }).safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { await decideAdvance(g.user, v.data.id, v.data.ok); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
export const POST = withMonthLock(POST_)
export const PATCH = withMonthLock(PATCH_)
