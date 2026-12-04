/** S25: GET the latest permission changes (who changed which permission and when). Super Admin only. */
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { permissionChanges } from '@/lib/security/permission-log'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  if (session.user.role !== 'SUPER_ADMIN') return errors.forbidden()
  return successResponse(await permissionChanges(60))
}
