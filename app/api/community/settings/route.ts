/** S144: community settings — on / off, a child's reply waits for an instructor, daily limits. GET community:read · PUT community:approve. */
import { NextRequest } from 'next/server'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { communitySettings, saveCommunitySettings } from '@/lib/community/engine'
import { fail, signedIn } from '@/lib/community/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await signedIn()
  if (error) return error
  if (!checkPermission(user!.role as never, 'community', 'read')) return errors.forbidden()
  return successResponse(await communitySettings())
}

export async function PUT(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  if (!checkPermission(user!.role as never, 'community', 'approve')) return errors.forbidden()
  try {
    await saveCommunitySettings(await request.json(), user!.id)
    return successResponse(await communitySettings(), 'Saved · اتحفظ')
  } catch (e) { return fail(e) }
}
