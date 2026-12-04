/** GET /api/staff/[id] — one staff member: details, effective permissions + where each comes from, hand-over counts, activity. */
import { successResponse } from '@/lib/api-response'
import { staffProfile } from '@/lib/staff/engine'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('read')
  if (g.err) return g.err
  try {
    return successResponse(await staffProfile(g.user!, (await params).id))
  } catch (e) {
    return staffFail(e)
  }
}
