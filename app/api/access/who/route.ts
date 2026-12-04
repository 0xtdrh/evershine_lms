/** GET /api/access/who?resource&action — «who can?» one permission (Super Admin only). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { whoCan } from '@/lib/access/engine'
import { ACTIONS, type Act } from '@/lib/job-titles/rules'
import { accessFail, superAdmin } from '@/lib/access/http'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const w = await superAdmin()
  if (w.err) return w.err
  const resource = req.nextUrl.searchParams.get('resource') ?? ''
  const action = req.nextUrl.searchParams.get('action') ?? ''
  if (!(ACTIONS as readonly string[]).includes(action)) return errors.badRequest('Bad action')
  try {
    return successResponse(await whoCan(resource, action as Act))
  } catch (e) {
    return accessFail(e)
  }
}
