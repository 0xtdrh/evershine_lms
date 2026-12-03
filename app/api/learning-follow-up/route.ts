/** Item 10 S82: students with lessons who stopped opening the platform (their places), the step each one is at. learning_followup:read. */
import { successResponse, errors } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { quietList } from '@/lib/followup/engine'
import { followUpUser } from '@/lib/followup/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await followUpUser('read')
  if (error) return error
  try {
    const r = await quietList(user!)
    return successResponse({ ...r, canExits: checkPermission(user!.role as never, 'learning_followup', 'approve') || checkPermission(user!.role as never, 'curriculum', 'update'), canSettings: checkPermission(user!.role as never, 'learning_followup', 'update') })
  } catch (e) { console.error('[FOLLOWUP_LIST]', e); return errors.internal() }
}
