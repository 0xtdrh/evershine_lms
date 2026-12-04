/** POST /api/staff/[id]/actions { action: activate | stop | signout } — account_management:update, inside your places. */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { setActive, signOutEverywhere } from '@/lib/staff/engine'
import { staffFail, staffGate } from '@/lib/staff/http'

export const dynamic = 'force-dynamic'
const schema = z.object({ action: z.enum(['activate', 'stop', 'signout']) })

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const g = await staffGate('act')
  if (g.err) return g.err
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const id = (await params).id
  try {
    if (p.data.action === 'signout') return successResponse(await signOutEverywhere(g.user!, id))
    return successResponse(await setActive(g.user!, id, p.data.action === 'activate'))
  } catch (e) {
    return staffFail(e)
  }
}
