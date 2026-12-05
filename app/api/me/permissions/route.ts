import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { myPermissions } from '@/lib/me/permissions'

export const dynamic = 'force-dynamic'

/**
 * GET /api/me/permissions
 *
 * Effective permissions of the logged-in user's role (static matrix + saved
 * Permissions-page overrides). Used by the sidebar to hide/show items.
 * The API routes enforce the same checks; this only drives the UI.
 * Screens batch 2 (S316): also the order of the menu sections (job title > role).
 * S331: the same answer is also sent with the dashboard page (lib/me/permissions.ts, app/dashboard/layout.tsx).
 */
export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const mine = await myPermissions(session.user)
  if (!mine) return errors.forbidden()
  return successResponse(mine)
}
