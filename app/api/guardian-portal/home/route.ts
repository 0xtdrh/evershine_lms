/** Phase 2 (28/11): GET — the parent's mobile home in one request (lib/portal/parent-home.ts). Parents only. */

import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { parentHome } from '@/lib/portal/parent-home'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role)) return errors.forbidden()
  try {
    return successResponse(await parentHome(session.user.id))
  } catch (e) {
    console.error('[PARENT_HOME]', e)
    return errors.internal()
  }
}
