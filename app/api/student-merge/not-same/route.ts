/** X01: POST { aId, bId } — staff say the pair is two different children; it is never suggested again (student_merge:create). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { markNotSame } from '@/lib/students/merge'

const body = z.object({ aId: z.string().min(1).max(40), bId: z.string().min(1).max(40) })

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await markNotSame(session.user, p.data.aId, p.data.bId)
  if (!r.ok) return r.status === 403 ? errors.forbidden() : errors.notFound('Student')
  return successResponse({ ok: true })
}
