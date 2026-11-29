/**
 * X02: the second parent, from the parent portal.
 * GET — me, the other parent(s) on my children, the open invite. POST { firstName, lastName?, phone, role? } — invite
 * (returns the one-time link to send on WhatsApp). DELETE ?id= — cancel the open invite.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { cancelInvite, createInvite, myFamilyParents } from '@/lib/family/co-parents'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const r = await myFamilyParents(session.user)
  if (!r) return errors.forbidden()
  return successResponse(r)
}

const body = z.object({ firstName: z.string().trim().min(2).max(60), lastName: z.string().trim().max(60).optional().nullable(), phone: z.string().trim().min(8).max(20), role: z.enum(['FATHER', 'MOTHER']).optional().nullable() })

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const limited = await rateLimit(`family-invite:${session.user.id}`, 10, 60 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await createInvite(session.user, p.data as never)
  if (!r.ok) return r.status === 403 ? errors.forbidden(r.message) : r.status === 409 ? errors.conflict(r.message ?? '') : errors.badRequest(r.message ?? '')
  return successResponse(r.value)
}

export async function DELETE(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const r = await cancelInvite(session.user, req.nextUrl.searchParams.get('id') ?? '')
  if (!r.ok) return r.status === 404 ? errors.notFound('Invite') : errors.conflict(r.message ?? '')
  return successResponse({ ok: true })
}
