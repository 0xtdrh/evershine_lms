/** Item 7 (owner 3/12): who approves «build it» photos. GET — staff · PUT { approvers: roles } — Super Admin / Admin. */
import { checkPermission } from '@/lib/rbac'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { BUILD_APPROVER_ROLES, buildSettings, saveBuildSettings } from '@/lib/videos/build-engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (['STUDENT', 'PARENT', 'GUARDIAN'].includes(session.user.role as string)) return errors.forbidden()
  return successResponse({ ...(await buildSettings()), canEdit: checkPermission(session.user.role as never, 'platform_settings', 'update'), roles: BUILD_APPROVER_ROLES })
}

export async function PUT(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'platform_settings', 'update')) return errors.forbidden()
  const p = z.object({ approvers: z.array(z.enum(BUILD_APPROVER_ROLES)).max(4) }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  await saveBuildSettings({ approvers: p.data.approvers as string[] }, session.user.id)
  return successResponse(await buildSettings(), 'Saved · اتحفظ')
}
