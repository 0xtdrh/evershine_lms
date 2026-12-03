/** 10-ب: the signed-in person for the education statistics APIs (RBAC education_stats). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'

export async function eduUser(action: 'read' | 'update' | 'export' | 'approve') {
  const { session, error } = await requireSession()
  if (error) return { error, user: null }
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  return checkPermission(user.role as never, 'education_stats', action) ? { error: null, user } : { error: errors.forbidden(), user: null }
}
