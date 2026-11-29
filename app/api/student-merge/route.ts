/**
 * X01: duplicate students. GET ?view=pairs (default) | requests | history — student_merge:read.
 * POST { keepId, dupId, reason? } — ask for a merge (student_merge:create); a manager's own request is merged at once.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { listMerges, possibleDuplicates, requestMerge } from '@/lib/students/merge'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const view = req.nextUrl.searchParams.get('view') ?? 'pairs'
  if (view === 'requests') return successResponse(await listMerges(session.user, 'PENDING'))
  if (view === 'history') return successResponse(await listMerges(session.user, 'ALL'))
  const r = await possibleDuplicates(session.user)
  if (!r.ok) return errors.forbidden()
  return successResponse((r as { value?: unknown }).value ?? [])
}

const body = z.object({ keepId: z.string().min(1).max(40), dupId: z.string().min(1).max(40), reason: z.string().trim().max(300).optional().nullable() })

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await requestMerge(session.user, p.data as never)
  if (!r.ok) return r.status === 403 ? errors.forbidden() : r.status === 404 ? errors.notFound('Student') : errors.conflict(r.message ?? '')
  return successResponse(r.value)
}
