/** Shared by /api/payroll* : the salaries permission + known errors → a clear answer. */
import type { Role } from '@prisma/client'
import { errorResponse, errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { ApprovalError } from '@/lib/approvals/engine'
import { PayrollError } from './engine'

export async function gate(action: 'read' | 'create' | 'update' | 'delete' | 'approve') {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, 'salaries', action)
  if (denied) return { error: denied }
  return { user: { id: session.user.id, role: session.user.role as string } }
}
export function failure(e: unknown) {
  if (e instanceof PayrollError || e instanceof ApprovalError) return errorResponse(e.code, e.message, e.status)
  console.error('[PAYROLL]', e)
  return errors.internal()
}
