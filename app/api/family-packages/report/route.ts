/** GET ?from&to — S2744: children, joins, stops and what is left after the cost, per package (money = managers only). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { packageReport } from '@/lib/family-packages/engine'
import { isRealDay } from '@/lib/validation/day'

export async function GET(req: NextRequest) {
  const g = await gate('read')
  if (g.error) return g.error
  const from = req.nextUrl.searchParams.get('from') ?? '', to = req.nextUrl.searchParams.get('to') ?? ''
  if (!isRealDay(from) || !isRealDay(to) || from > to) return errors.badRequest('Choose the dates · اختار التواريخ')
  try { return successResponse(await packageReport(g.user, from, to)) } catch (e) { return failure(e) }
}
