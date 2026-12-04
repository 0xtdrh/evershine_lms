/** POST /api/access/view-as { subject } — S305: what a role / title / person may do (read-only preview, logged). Super Admin only. */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { parseSubject, viewAs } from '@/lib/access/engine'
import { accessFail, superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function POST(req: Request) {
  const w = await superAdmin()
  if (w.err) return w.err
  const p = z.object({ subject: z.string().min(5).max(50) }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const s = parseSubject(p.data.subject)
  if (!s) return errors.badRequest('Bad subject')
  try {
    return successResponse(await viewAs(w.user!.id, s))
  } catch (e) {
    return accessFail(e)
  }
}
