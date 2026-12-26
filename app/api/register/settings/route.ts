/** 6-1-ب: PUT — change the registration sentences / hold hours (platform_settings:update: management only, S2646). */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { successResponse, errors } from '@/lib/api-response'
import { registerSettingsSchema } from '@/lib/register/settings'
import { saveRegisterSettings } from '@/lib/register/engine'
import { fail } from '@/lib/register/http'

export async function PUT(req: NextRequest) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'platform_settings', 'update')) return errors.forbidden()
  try { return successResponse(await saveRegisterSettings(s.user.id as string, registerSettingsSchema.parse(await req.json()) as never)) } catch (e) { return fail(e) }
}
