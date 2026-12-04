/** Step 4 (owner 4/12): DELETE = stop a temporary permission now (Super Admin / Admin). */
import { checkPermission } from '@/lib/rbac'
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { GrantError, revokeGrant } from '@/lib/permissions/temporary'

export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'account_management', 'update')) return errors.forbidden()
  const { id } = await params
  try {
    return successResponse(await revokeGrant({ id: s.user.id as string, role: s.user.role as string }, id))
  } catch (e) {
    if (e instanceof GrantError) return errorResponse(e.code, e.message, e.status)
    console.error('[TEMP_GRANT_REVOKE]', e)
    return errors.internal()
  }
}
