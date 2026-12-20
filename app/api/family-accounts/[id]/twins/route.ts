/**
 * X01: one child written in two family accounts.
 * GET  /api/family-accounts/[id]/twins — children of this account that look like a child in another account.
 * POST { memberId, studentId | otherMemberId, role? } — «the same child»: both parents follow one child (family_accounts:update);
 *      with same: false — «not the same child»: never asked again (undo: true brings it back).
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { canSeeAccount, staffSession } from '@/lib/accounts/staff'
import { linkTwin, markNotTwin, twinsOf } from '@/lib/family/twins'

import type { Outcome } from '@/lib/family/co-parents'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ id: string }> }

export async function GET(_r: NextRequest, { params }: P) {
  const s = await staffSession('read')
  if (s.error) return s.error
  const { id } = await params
  if (!(await canSeeAccount(s.user, id))) return errors.notFound('Account')
  return successResponse(await twinsOf(s.user, id))
}

const body = z.object({ memberId: z.string().min(1).max(40), studentId: z.string().max(40).optional().nullable(), otherMemberId: z.string().max(40).optional().nullable(), role: z.enum(['FATHER', 'MOTHER']).optional().nullable(), same: z.boolean().optional(), undo: z.boolean().optional() })

export async function POST(req: NextRequest, { params }: P) {
  const s = await staffSession('update')
  if (s.error) return s.error
  const { id } = await params
  if (!(await canSeeAccount(s.user, id))) return errors.notFound('Account')
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r: Outcome<unknown> = p.data.same === false ? await markNotTwin(id, p.data as never) : await linkTwin(s.user, id, p.data as never)
  return r.ok ? successResponse(r.value ?? null) : errorResponse(r.code ?? 'REFUSED', r.message ?? '', r.status ?? 400)
}
