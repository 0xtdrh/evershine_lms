/** PUT /api/staff/[id]/manager { managerId | null } — S309 direct manager (account_management:update). */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { setManager } from '@/lib/staff/engine'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'
const schema = z.object({ managerId: z.string().min(5).max(40).nullable() })

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await setManager(g.user!, (await params).id, p.data.managerId))
  } catch (e) {
    return staffFail(e)
  }
}
