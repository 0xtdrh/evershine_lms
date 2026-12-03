/** Item 10: the signed-in staff member for the learning follow-up APIs (portal roles never). */
import { requireSession } from '@/lib/academic/api-helpers'
import { errors } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'

export async function followUpUser(need: 'read' | 'update' | 'exits') {
  const { session, error } = await requireSession()
  if (error) return { error, user: null }
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  const ok = need === 'exits'
    ? checkPermission(user.role as never, 'learning_followup', 'approve') || checkPermission(user.role as never, 'curriculum', 'update')
    : checkPermission(user.role as never, 'learning_followup', need)
  return ok ? { error: null, user } : { error: errors.forbidden(), user: null }
}
