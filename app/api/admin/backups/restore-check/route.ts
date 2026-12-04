/** GET /api/admin/backups/restore-check — S335: the last weekly restore test of the newest backup (Super Admin only). */
import { successResponse } from '@/lib/api-response'
import { requireSuperAdmin } from '@/lib/backup/require-super-admin'
import { readRestoreCheck } from '@/lib/backup/restore-check'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

export async function GET() {
  const { error } = await requireSuperAdmin()
  if (error) return error
  return successResponse(await readRestoreCheck())
}
