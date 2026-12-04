/** Step 4 (owner 4/12): temporary permissions. GET = the list · POST { userId, resource, actions, endsAt, reason }. Super Admin / Admin. */
import { checkPermission } from '@/lib/rbac'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { auth } from '@/lib/auth'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { createGrant, GrantError, listGrants } from '@/lib/permissions/temporary'

const schema = z.object({
  userId: z.string().min(5).max(40),
  resource: z.string().min(2).max(60),
  actions: z.array(z.enum(['create', 'read', 'update', 'delete', 'approve', 'export'])).min(1).max(6),
  endsAt: z.string().min(10).max(40),
  reason: z.string().trim().min(3).max(300),
})

async function who() {
  const s = await auth()
  if (!s?.user) return { err: errors.unauthorized(), user: null }
  if (!checkPermission(s.user.role as never, 'account_management', 'update')) return { err: errors.forbidden(), user: null }
  return { err: null, user: { id: s.user.id as string, role: s.user.role as string } }
}

export async function GET() {
  const w = await who()
  if (w.err) return w.err
  return successResponse(await listGrants())
}

export async function POST(req: NextRequest) {
  const w = await who()
  if (w.err) return w.err
  const p = schema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const endsAt = new Date(p.data.endsAt)
  if (Number.isNaN(endsAt.getTime())) return errors.badRequest('Bad end date · تاريخ النهاية غلط')
  try {
    return successResponse(await createGrant(w.user!, { ...(p.data as { userId: string; resource: string; actions: string[]; reason: string }), endsAt }))
  } catch (e) {
    if (e instanceof GrantError) return errorResponse(e.code, e.message, e.status)
    console.error('[TEMP_GRANT]', e)
    return errors.internal()
  }
}
