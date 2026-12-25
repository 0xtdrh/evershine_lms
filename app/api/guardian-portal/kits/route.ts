/** 2-ج (S2768): the parent sees the kits his children rent · POST = «longer» or «a part is missing». Module off = nothing to show. */
import { NextRequest } from 'next/server'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { invFailure } from '@/lib/inventory/http'
import { askAboutKit, familyKits } from '@/lib/inventory/rent'
import { rentAskSchema } from '@/lib/inventory/rules'
import { isModuleOn } from '@/lib/platform/settings'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'

export const dynamic = 'force-dynamic'

async function parent() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  if (session.user.role !== 'PARENT' && session.user.role !== 'GUARDIAN') return { error: errors.forbidden() }
  return { id: session.user.id as string }
}
export async function GET() {
  const p = await parent()
  if (p.error) return p.error
  try { return successResponse((await isModuleOn('inventory')) ? await familyKits(p.id) : []) } catch (e) { return invFailure(e) }
}
export async function POST(req: NextRequest) {
  const p = await parent()
  if (p.error) return p.error
  if (!(await isModuleOn('inventory'))) return errorResponse('MODULE_OFF', 'Not open now · مش متاح دلوقتي', 403)
  const v = rentAskSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  const limited = await rateLimit(`kit-ask:${p.id}`, 20, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try { return successResponse(await askAboutKit(p.id, v.data)) } catch (e) { return invFailure(e) }
}
