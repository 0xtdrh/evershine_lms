/** Packages batch: the discount rules of packages (package discount by number of pieces, full year, early signing). GET partners:read, PUT partner_finance:approve. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { getRules, saveRules } from '@/lib/packages/engine'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'read')
  if (denied) return denied
  return successResponse(await getRules())
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partner_finance', 'approve')
  if (denied) return denied
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return errors.badRequest('Nothing was sent · مفيش بيانات')
  return successResponse(await saveRules(session.user.id, body), 'Saved · اتحفظ')
}

