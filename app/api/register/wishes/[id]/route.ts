/** Registration د4 S425: DELETE — close a wanted time (handled by phone, no longer wanted) (waiting_list:update, own places). */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { closeWish } from '@/lib/register/wish-engine'
import { fail } from '@/lib/register/http'

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'waiting_list', 'update')) return errors.forbidden()
  try { return successResponse(await closeWish({ id: s.user.id as string, role: s.user.role as string }, (await params).id)) } catch (e) { return fail(e) }
}
