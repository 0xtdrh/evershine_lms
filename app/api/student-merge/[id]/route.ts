/** X01: POST { approve: boolean, note? } — a manager decides a merge request (student_merge:approve). */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { decideMerge } from '@/lib/students/merge'

const body = z.object({ approve: z.boolean(), note: z.string().trim().max(300).optional().nullable() })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id } = await params
  const p = body.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await decideMerge(session.user, id, p.data.approve, p.data.note ?? null)
  if (!r.ok) return r.status === 403 ? errors.forbidden(r.message) : r.status === 404 ? errors.notFound('Request') : errors.conflict(r.message ?? '')
  return successResponse(r.value)
}
