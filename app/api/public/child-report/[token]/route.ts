/** S2798: GET — what the child's link shows (no sign-in, rate limited; a stopped or finished link shows nothing). */
import { errors, successResponse } from '@/lib/api-response'
import { rateLimit } from '@/lib/rate-limit-db'
import { clientIpFrom } from '@/lib/http/client-ip'
import { publicChildReport } from '@/lib/child-link/engine'

export const dynamic = 'force-dynamic'
export async function GET(req: Request, { params }: { params: Promise<{ token: string }> }) {
  const rl = await rateLimit(`child-report:${clientIpFrom(req.headers) || 'unknown'}`, 60, 10 * 60_000)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const { token } = await params, v = /^[\w-]{20,64}$/.test(token) ? await publicChildReport(token) : null
  return v ? successResponse(v) : errors.notFound('Report')
}
