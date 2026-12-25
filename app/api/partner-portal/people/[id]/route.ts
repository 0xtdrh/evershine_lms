/** PATCH /api/partner-portal/people/[id] { isActive?, role?, newLink? } — partners B1: the manager switches one of his people off / on, changes the role, or asks a fresh password link. Never a manager account. */
import type { NextRequest } from 'next/server'
import { outcome } from '@/lib/partners/http'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { managesPeople } from '@/lib/partner-portal/rules'
import { changePerson } from '@/lib/partner-portal/staff'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!managesPeople(ctx.role, ctx.places) || ctx.preview) return refuse('FORBIDDEN', 'Only the manager changes accounts · تغيير الحسابات للمدير بس')
  const { id } = await params
  const r = await changePerson(ctx.userId, ctx.partnerId, id, ((await request.json().catch(() => null)) ?? {}) as never, { byManager: true })
  if (r.ok) await portalLog(ctx, 'CHANGE_PERSON', id)
  return outcome(r, 'Saved · اتحفظ')
}
