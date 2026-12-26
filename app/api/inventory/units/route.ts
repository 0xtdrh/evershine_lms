/**
 * KITS STAGE 1: GET = units (?campusId&locType&itemId&condition&holderId&q&overdue=1&maintenance=1&mine=1). An instructor
 * without inventory:update sees only the units he holds. POST = new numbered units with QR codes (inventory:create).
 */
import { NextRequest } from 'next/server'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { unitsCreateSchema } from '@/lib/inventory/rules'
import { canManage, createUnits, listUnits } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const g = await invGate('read')
  if (g.error) return g.error
  try {
    const mine = q.get('mine') === '1' || (g.user.role === 'TEACHER' && !(await canManage(g.user)))
    return successResponse(await listUnits(g.places, {
      campusId: q.get('campusId') || undefined, locType: q.get('locType') || undefined, itemId: q.get('itemId') || undefined,
      condition: q.get('condition') || undefined, holderId: q.get('holderId') || undefined, q: q.get('q') || undefined,
      overdue: q.get('overdue') === '1', ids: q.get('ids')?.split(',').filter(Boolean), maintenanceDue: q.get('maintenance') === '1',
    }, mine ? { teacherOnly: g.user.id } : undefined))
  } catch (e) { return invFailure(e) }
}

export async function POST(request: NextRequest) {
  const g = await invGate('create')
  if (g.error) return g.error
  const p = unitsCreateSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return createdResponse(await createUnits(p.data, g.user, g.places)) } catch (e) { return invFailure(e) }
}
