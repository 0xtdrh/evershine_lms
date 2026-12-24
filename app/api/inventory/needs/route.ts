/** KITS STAGE 1 (S1437): GET ?levelId = what the level's sessions need; PUT = one row (qty 0 on the level row removes it); DELETE ?id. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { body, invFailure, invGate } from '@/lib/inventory/http'
import { needSchema } from '@/lib/inventory/rules'
import { needsOfLevel, removeNeed, saveNeed } from '@/lib/inventory/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const g = await invGate('read')
  if (g.error) return g.error
  const levelId = request.nextUrl.searchParams.get('levelId')
  if (!levelId) return errors.badRequest('levelId · المستوى')
  try { return successResponse(await needsOfLevel(levelId)) } catch (e) { return invFailure(e) }
}

export async function PUT(request: NextRequest) {
  const g = await invGate('update')
  if (g.error) return g.error
  const p = needSchema.safeParse(await body(request))
  if (!p.success) return errors.validation(p.error)
  try { return successResponse(await saveNeed(p.data, g.user.id)) } catch (e) { return invFailure(e) }
}

export async function DELETE(request: NextRequest) {
  const g = await invGate('update')
  if (g.error) return g.error
  const id = request.nextUrl.searchParams.get('id')
  if (!id) return errors.badRequest('id')
  try { await removeNeed(id); return successResponse({ ok: true }) } catch (e) { return invFailure(e) }
}
