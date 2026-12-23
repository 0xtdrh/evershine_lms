/**
 * S1719–S1722 + S2464 (owner 21/12 + 24/12, docs/design-loss-alert.md) — «the group will lose».
 * GET  /api/groups/[id]/loss(?students=&price=) — the colour, students needed, what to do; money lines only for people who
 *      see company money. RBAC business_growth:read + the group is in the person's places.
 * POST /api/groups/[id]/loss { action: 'OPEN_ANYWAY', reason } — a warning, not a block: recorded (group_start:update).
 *      { action: 'SET_MINIMUM' } — the break-even becomes the group's «minimum to start» (platform_settings:update, like Group policies).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { canSeeGroup } from '@/lib/places/server'
import { groupLoss, openAnyway, setMinimum } from '@/lib/loss/engine'

export const dynamic = 'force-dynamic'

async function who() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized() }
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'business_growth', 'read')) return { error: errors.forbidden() }
  return { user: { id: session.user.id, role } }
}
const nOr = (v: string | null, max: number) => (v != null && v !== '' && Number.isFinite(Number(v)) ? Math.min(max, Math.max(0, Math.round(Number(v)))) : undefined)

export async function GET(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who()
  if (w.error) return w.error
  const { id } = await params
  const sp = request.nextUrl.searchParams
  try {
    const data = await groupLoss(w.user, id, { students: nOr(sp.get('students'), 500), price: nOr(sp.get('price'), 1_000_000) })
    return data ? successResponse(data) : errors.notFound('Group')
  } catch (e) {
    console.error('group loss failed', e)
    return errors.internal()
  }
}

const body = z.discriminatedUnion('action', [
  z.object({ action: z.literal('OPEN_ANYWAY'), reason: z.string().trim().min(3).max(300) }),
  z.object({ action: z.literal('SET_MINIMUM') }),
])

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const w = await who()
  if (w.error) return w.error
  const { id } = await params
  if (!(await canSeeGroup(w.user, id))) return errors.notFound('Group')
  const p = body.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.badRequest('Write the reason (3 letters or more) · اكتب السبب (3 حروف على الأقل)')
  try {
    if (p.data.action === 'OPEN_ANYWAY') {
      if (!checkPermission(w.user.role, 'group_start', 'update')) return errors.forbidden('Only a manager approves opening it anyway · المدير بس اللي يوافق «افتحه برضه»')
      const r = await openAnyway(w.user, id, p.data.reason)
      return r.ok ? successResponse(r) : errors.badRequest(r.code === 'NOT_LOSING' ? 'The group is not losing · الجروب مش خسران' : 'Group not found')
    }
    if (!checkPermission(w.user.role, 'platform_settings', 'update')) return errors.forbidden()
    const r = await setMinimum(w.user, id)
    return r.ok ? successResponse(r) : errors.badRequest('No number of students covers the costs at this price · مفيش عدد يغطي التكلفة بالسعر ده')
  } catch (e) {
    console.error('group loss action failed', e)
    return errors.internal()
  }
}
