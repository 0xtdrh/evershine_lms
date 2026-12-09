/**
 * Registration د5 S434 «was registering easy?»: POST { bookingId, score 1–5, note? } — the family (or the desk asking it) answers
 * once per registration; GET — the team's summary in my places (family_accounts:read).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { createdResponse, errors, successResponse } from '@/lib/api-response'
import { feedbackSchema } from '@/lib/register/welcome'
import { feedbackOverview, saveFeedback } from '@/lib/register/welcome-engine'
import { fail, who } from '@/lib/register/http'

export async function POST(req: NextRequest) {
  const w = await who()
  if (w.error) return w.error
  const parsed = feedbackSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const me = w.who!
  try { return createdResponse(await saveFeedback(me.kind === 'FAMILY' ? { kind: 'FAMILY', guardianId: me.guardianId, userId: me.userId } : { kind: 'STAFF', userId: me.userId, role: me.role }, parsed.data)) } catch (e) { return fail(e) }
}

export async function GET() {
  const s = await auth()
  if (!s?.user) return errors.unauthorized()
  if (!checkPermission(s.user.role as never, 'family_accounts', 'read')) return errors.forbidden()
  try { return successResponse(await feedbackOverview({ id: s.user.id as string, role: s.user.role as string })) } catch (e) { return fail(e) }
}
