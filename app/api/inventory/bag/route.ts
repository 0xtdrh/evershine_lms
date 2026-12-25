/** KITS STAGE 1 (S1435): «tomorrow's bag» — GET ?date=YYYY-MM-DD (default tomorrow) &teacherUserId (staff only; an instructor gets his own). */
import { isRealDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { invFailure, invGate } from '@/lib/inventory/http'
import { canManage } from '@/lib/inventory/engine'
import { bagFor } from '@/lib/inventory/schedule'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const g = await invGate('read')
  if (g.error) return g.error
  const date = q.get('date') || undefined
  if (date && !isRealDay(date)) return errors.badRequest('date YYYY-MM-DD')
  try {
    const other = q.get('teacherUserId')
    const who = other && other !== g.user.id && (await canManage(g.user)) ? other : g.user.id
    return successResponse(await bagFor(who, date))
  } catch (e) { return invFailure(e) }
}
