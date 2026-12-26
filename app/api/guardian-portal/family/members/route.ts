/** POST /api/guardian-portal/family/members — six phases 1-A: the family adds a child (before any booking). */

import { NextRequest } from 'next/server'
import { createdResponse, errors } from '@/lib/api-response'
import { memberSchema } from '@/lib/accounts/rules'
import { addMember } from '@/lib/accounts/engine'
import { accountError } from '@/lib/accounts/http'
import { warnTwin } from '@/lib/family/twins'
import { familySession } from '@/lib/accounts/portal'

export async function POST(request: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const parsed = memberSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    const m = await addMember(f.guardian.id, parsed.data)
    // X01: the other parent may have written this child already → the front desk hears before any booking
    await warnTwin(m.id)
    return createdResponse(m)
  } catch (e) {
    return accountError(e)
  }
}
