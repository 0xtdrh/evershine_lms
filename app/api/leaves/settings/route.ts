/** S2731: leave days a year, weekly days off, which kinds use the balance. GET = any employee; PUT = platform_settings:update. ?me=1 adds the person's own balance. */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { isStaffRole } from '@/lib/staff/rules'
import { balances, leaveSettings, saveLeaveSettings } from '@/lib/leaves/balance'
import { leaveSettingsSchema } from '@/lib/leaves/balance-rules'

export async function GET(req: NextRequest) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!isStaffRole(s.user.role)) return errors.forbidden()
  const me = req.nextUrl.searchParams.get('me') === '1' ? (await balances([s.user.id])).get(s.user.id) ?? null : null
  return successResponse({ ...(await leaveSettings()), me })
}
export async function PUT(req: Request) {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role, 'platform_settings', 'update')) return errors.forbidden()
  const v = leaveSettingsSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  await saveLeaveSettings(v.data, s.user.id)
  return successResponse(v.data)
}
