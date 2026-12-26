/** New paying students and who they are credited to; the doubtful ones wait for a decision. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/payroll/http'
import { creditList, decideCredit } from '@/lib/payroll/engine'
import { isYm } from '@/lib/payroll/rules'

export async function GET(req: NextRequest) {
  const g = await gate('read')
  if (g.error) return g.error
  const ym = req.nextUrl.searchParams.get('month')
  if (!isYm(ym)) return errors.badRequest('Choose the month · اختار الشهر')
  try { return successResponse(await creditList(g.user, ym)) } catch (e) { return failure(e) }
}
const id = z.string().min(1).max(40)
const body = z.object({ id, status: z.enum(['COUNTED', 'REFUSED']), userId: id.nullish(), sharedWithId: id.nullish(), sharePct: z.number().int().min(1).max(99).nullish(), reason: z.string().trim().min(3, 'Write the reason · اكتب السبب').max(200) })
export async function PATCH(req: NextRequest) {
  const g = await gate('approve')
  if (g.error) return g.error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const d = v.data
  try { await decideCredit(g.user, d.id, { status: d.status, userId: d.userId, sharedWithId: d.sharedWithId, sharePct: d.sharePct, reason: d.reason }); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
