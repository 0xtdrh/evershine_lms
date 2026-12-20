/** The event editor's pickers (places, team people, courses). events:create or events:update */
import { successResponse, errors } from '@/lib/api-response'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { editorOptions } from '@/lib/events/engine'
import { fail } from '@/lib/events/http'

export async function GET() {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  const role = s.user.role as never
  if (!checkPermission(role, 'events', 'create') && !checkPermission(role, 'events', 'update')) return errors.forbidden()
  try { return successResponse(await editorOptions({ id: s.user.id as string, role: s.user.role as string })) } catch (e) { return fail(e) }
}
