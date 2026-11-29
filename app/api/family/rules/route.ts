/** «قواعدي»: GET — every rule the family needs (general from today's settings, each child's group, policies, how-to). Parents and students. */

import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { familyRules, generalFamilyRules } from '@/lib/rules/family-rules-engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role
  if (role === 'PARENT' || role === 'GUARDIAN') return successResponse(await familyRules(session.user))
  // students and staff see the general rules (staff: to know what families are told)
  if (role === 'STUDENT' || role === 'TEACHER') return successResponse({ general: await generalFamilyRules(), groups: [], agreements: [], guide: [] })
  if (['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT'].includes(role)) return successResponse({ general: await generalFamilyRules(), groups: [], agreements: [], guide: [] })
  return errors.forbidden()
}
