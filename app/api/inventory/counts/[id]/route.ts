/**
 * KITS STAGE 1 (S1448): GET = the count with its lines; POST { op } = scan { code } | line { lineId, counted } |
 * submit { note } (inventory:update) | approve / reject (inventory:approve).
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { countDetail, decideCount, scanInCount, setCountLine, submitCount } from '@/lib/inventory/counts'

export const dynamic = 'force-dynamic'

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const g = await invGate('read')
  if (g.error) return g.error
  try { return successResponse(await countDetail((await params).id, g.places)) } catch (e) { return invFailure(e) }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const b = ((await body(request)) ?? {}) as { op?: string; code?: string; lineId?: string; counted?: number | null; note?: string }
  const decide = b.op === 'approve' || b.op === 'reject'
  const g = await invGate(decide ? 'approve' : 'update')
  if (g.error) return g.error
  const id = (await params).id
  try {
    if (b.op === 'scan') return successResponse(await scanInCount(id, String(b.code ?? ''), g.places))
    if (b.op === 'line') return successResponse(await setCountLine(id, String(b.lineId ?? ''), b.counted == null ? null : Number(b.counted), g.places))
    if (b.op === 'submit') return successResponse(await submitCount(id, g.user, g.places, b.note))
    if (decide) return successResponse(await decideCount(id, b.op === 'approve', g.user, g.places))
    return errors.badRequest('op · العملية')
  } catch (e) { return invFailure(e) }
}
