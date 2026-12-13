/** GET — the rest of one course for its tabs: special prices per place, running groups, recorded and One-to-One prices. */
import { errors, successResponse } from '@/lib/api-response'
import { hubDetail } from '@/lib/courses/hub-engine'
import { hubUser } from '@/lib/courses/hub-http'

export const dynamic = 'force-dynamic'

export async function GET(_r: Request, { params }: { params: Promise<{ kind: string; id: string }> }) {
  const u = await hubUser()
  if ('error' in u) return u.error
  const { kind, id } = await params
  if (kind !== 'TRACK' && kind !== 'COURSE') return errors.badRequest('Unknown kind')
  const d = await hubDetail(u.user, u.access, kind, id)
  return d ? successResponse(d) : errors.notFound('Course')
}
