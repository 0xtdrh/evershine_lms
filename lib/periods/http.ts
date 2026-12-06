/** 1-ج: shared route helpers for /api/schedule-periods* (permission + PeriodError → response). */
import type { Role } from '@prisma/client'
import { errorResponse, errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { PeriodError } from './engine'

export async function periodsGate(action: 'read' | 'create' | 'update' | 'delete') {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, 'schedule_periods', action)
  if (denied) return { error: denied }
  return { user: { id: session.user.id, role: session.user.role as string } }
}

export function periodFailure(e: unknown) {
  if (e instanceof PeriodError) {
    if (e.status === 404) return errors.notFound('Period')
    return errorResponse(e.code, e.message, e.status)
  }
  console.error('[schedule-periods]', e)
  return errors.internal()
}
