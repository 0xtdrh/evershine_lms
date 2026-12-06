/**
 * 6-8: POST { sid, step, phone?, name?, source?, mode? } — how far someone went in the 3 steps (funnel + follow-up). Rate-limited.
 * د6 (6/12): the wizard is for signed-in families and the branch desk now. A signed-in family is tracked by its account
 * (guardianId + the account's mobile and name; the browser's values are ignored) so «finish your registration» can reach it.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { auth } from '@/lib/auth'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { trackStep } from '@/lib/register/funnel'

const schema = z.object({ sid: z.string().min(8).max(40).regex(/^[A-Za-z0-9_-]+$/), step: z.number().int().min(1).max(3), phone: z.string().max(30).nullish(), name: z.string().max(120).nullish(), source: z.string().max(40).nullish(), mode: z.enum(['PUBLIC', 'FAMILY', 'STAFF']).nullish() })

async function signedInFamily() {
  const s = await auth().catch(() => null)
  const role = s?.user?.role as string | undefined
  if (!s?.user || (role !== 'PARENT' && role !== 'GUARDIAN')) return { staff: !!s?.user, family: null }
  const { guardianOfUser } = await import('@/lib/accounts/engine')
  const g = await guardianOfUser(s.user.id)
  return { staff: false, family: g ? { guardianId: g.id, phone: g.phoneNumber, name: `${g.firstName} ${g.lastName}`.trim() } : null }
}

export async function POST(req: NextRequest) {
  const limited = await rateLimit(`register-progress:ip:${requestIp(req)}`, 300, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const parsed = schema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try {
    const me = await signedInFamily()
    const v = me.family
      ? { ...parsed.data, ...me.family, mode: 'FAMILY' as const }
      : { ...parsed.data, phone: me.staff ? null : parsed.data.phone, mode: me.staff ? ('STAFF' as const) : parsed.data.mode, guardianId: null }
    await trackStep(parsed.data.sid, parsed.data.step, v)
    return successResponse({ ok: true })
  } catch { return errors.internal() }
}
