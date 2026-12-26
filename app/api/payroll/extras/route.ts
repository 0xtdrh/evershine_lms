/** A one-time bonus or deduction of a month that is not paid yet. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/payroll/http'
import { deleteExtra, writeExtra } from '@/lib/payroll/engine'
import { extraSchema } from '@/lib/payroll/rules'

export async function POST(req: NextRequest) {
  const g = await gate('create')
  if (g.error) return g.error
  const v = extraSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const d = v.data
  try { return successResponse(await writeExtra(g.user, { userId: d.userId, ym: d.ym, amount: d.amount, reason: d.reason })) } catch (e) { return failure(e) }
}
export async function DELETE(req: NextRequest) {
  const g = await gate('create')
  if (g.error) return g.error
  try { await deleteExtra(g.user, req.nextUrl.searchParams.get('id') ?? ''); return successResponse({ ok: true }) } catch (e) { return failure(e) }
}
