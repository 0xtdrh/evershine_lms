/**
 * POST /api/partners/wizard — partners B1: add a body in 3 steps (who + how we work together → place, programmes and
 * switches → its people). Answers the partner id and the one-time password links of the people. RBAC partners:create.
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { createdResponse, errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { outcome } from '@/lib/partners/http'
import { wizardCreate } from '@/lib/partner-portal/staff'

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'create')
  if (denied) return denied
  const body = await request.json().catch(() => null)
  if (!body || typeof body !== 'object') return errors.badRequest('Nothing was sent · مفيش بيانات')
  const r = await wizardCreate(session.user.id, body as never)
  if (!r.ok) return outcome(r)
  return createdResponse((r as { value: unknown }).value, 'Partner added · الجهة اتضافت')
}
