/** Packages batch: ready packages (templates). GET partners:read, POST partners:update ({ id? } = change one). */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { outcome } from '@/lib/partners/http'
import { listTemplates, saveTemplate } from '@/lib/packages/engine'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'read')
  if (denied) return denied
  return successResponse(await listTemplates())
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'update')
  if (denied) return denied
  const body = (await request.json().catch(() => null)) as { id?: unknown } | null
  if (!body || typeof body !== 'object') return errors.badRequest('Nothing was sent · مفيش بيانات')
  return outcome(await saveTemplate(typeof body.id === 'string' && body.id ? body.id : null, body as never), 'Saved · اتحفظ')
}
