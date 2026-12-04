/** S306: the signed-in staff member opened the user guide (one onboarding step). */
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { markGuideRead } from '@/lib/staff/hr-engine'
import { STAFF_ROLES } from '@/lib/staff/rules'

export const dynamic = 'force-dynamic'

export async function POST() {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!(STAFF_ROLES as readonly string[]).includes(s.user.role as string)) return errors.forbidden()
  await markGuideRead(s.user.id as string)
  return successResponse({ ok: true })
}
