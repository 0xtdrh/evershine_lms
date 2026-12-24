/** KITS STAGE 1: the full history (?campusId&itemId&kind&from&to). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { invFailure, invGate } from '@/lib/inventory/http'
import { listMoves } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams
  const g = await invGate('read')
  if (g.error) return g.error
  if (g.user.role === 'TEACHER') return errors.forbidden()
  try { return successResponse(await listMoves(g.places, { campusId: q.get('campusId') || undefined, itemId: q.get('itemId') || undefined, kind: q.get('kind') || undefined, from: q.get('from') || undefined, to: q.get('to') || undefined })) } catch (e) { return invFailure(e) }
}
