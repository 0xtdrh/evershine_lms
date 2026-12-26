/** S2682: who works between two days (?from&to, 45 days at most). users:read, inside your places. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { isRealDay } from '@/lib/validation/day'
import { staffDays } from '@/lib/staff/today'
import { staffFail, staffGate } from '@/lib/staff/http'

export async function GET(req: NextRequest) {
  const g = await staffGate('read')
  if (g.err) return g.err
  const from = req.nextUrl.searchParams.get('from') ?? '', to = req.nextUrl.searchParams.get('to') ?? ''
  if (!isRealDay(from) || !isRealDay(to) || from > to || Date.parse(to) - Date.parse(from) > 45 * 86_400_000) return errors.badRequest('Choose the days (45 at most) · اختار الأيام (45 بالكتير)')
  try { return successResponse(await staffDays(g.user!, from, to)) } catch (e) { return staffFail(e) }
}
