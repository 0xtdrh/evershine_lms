/** Registration د4 S425: GET — the «wanted times» of families in my places + level / day / time ideas (waiting_list:read). */
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { staffWishes } from '@/lib/register/wish-engine'
import { fail } from '@/lib/register/http'

export async function GET() {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'waiting_list', 'read')) return errors.forbidden()
  try { return successResponse(await staffWishes({ id: s.user.id as string, role: s.user.role as string })) } catch (e) { return fail(e) }
}
