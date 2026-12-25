/** POST /api/staff/[id]/end-service — S307 one button: stop, sign out, end temporary grants, hand over (account_management:update). */
import { errors, successResponse } from '@/lib/api-response'
import { cancelPlannedEnd, endService } from '@/lib/staff/engine'
import { endServiceSchema } from '@/lib/staff/rules'
import { staffFail, staffGate } from '@/lib/staff/http'
import { securityAlert } from '@/lib/security/alerts'

export const dynamic = 'force-dynamic'

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  const p = endServiceSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    const out = await endService(g.user!, (await params).id, p.data)
    if (!('planned' in out)) void securityAlert('STAFF_ENDED', { actorId: g.user!.id, text: `${(await params).id} — ${p.data.reason}`, textAr: `إنهاء خدمة موظف — ${p.data.reason}` })
    return successResponse(out)
  } catch (e) {
    return staffFail(e)
  }
}

/** DELETE — S2678: forget the last working day written in advance (they stay). */
export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  try {
    return successResponse(await cancelPlannedEnd(g.user!, (await params).id))
  } catch (e) {
    return staffFail(e)
  }
}
