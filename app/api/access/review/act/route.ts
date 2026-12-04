/** S308 POST /api/access/review/act { kind, id } — one click: remove / end / stop (Super Admin only). */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { reviewAct } from '@/lib/staff/hr-engine'
import { staffFail } from '@/lib/staff/http'
import { superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'
const schema = z.object({ kind: z.enum(['PERSONAL', 'TEMPORARY', 'PLACE', 'ACCOUNT']), id: z.string().min(3).max(40) })

export async function POST(req: Request) {
  const g = await superAdmin()
  if (g.err) return g.err
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  try {
    return successResponse(await reviewAct(g.user!.id, p.data.kind, p.data.id))
  } catch (e) {
    return staffFail(e)
  }
}
