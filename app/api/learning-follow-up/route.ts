/** Item 10 S82: students with lessons who stopped opening the platform (their places), the step each one is at. learning_followup:read. */
import { successResponse, errors } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { quietList } from '@/lib/followup/engine'
import { followUpUser } from '@/lib/followup/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  // 14/12: the curriculum team (an instructor who edits lessons) may open «where they stop» only: no students list for them
  const { user } = await followUpUser('read')
  if (!user) {
    const only = await followUpUser('exits')
    return only.error ?? successResponse({ settings: { on: true, days: [] }, list: [], canQuiet: false, canExits: true, canSettings: false })
  }
  try {
    const r = await quietList(user)
    return successResponse({ ...r, canQuiet: true, canExits: checkPermission(user!.role as never, 'learning_followup', 'approve') || checkPermission(user!.role as never, 'curriculum', 'update'), canSettings: checkPermission(user!.role as never, 'learning_followup', 'update') })
  } catch (e) { console.error('[FOLLOWUP_LIST]', e); return errors.internal() }
}
