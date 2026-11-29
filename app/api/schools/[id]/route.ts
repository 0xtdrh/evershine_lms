/** 9-ج: PATCH { name?, area?, type?, isActive? } — staff (students:update). POST { intoId } — merge this school into another. */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { SCHOOL_TYPES } from '@/lib/schools/rules'
import { mergeSchools, updateSchool } from '@/lib/schools/engine'

const patchSchema = z.object({ name: z.string().trim().min(2).max(160).optional(), area: z.string().trim().max(120).optional().nullable(), city: z.string().trim().max(80).optional().nullable(), type: z.enum(SCHOOL_TYPES).optional(), isActive: z.boolean().optional() })

async function staff() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, 'students', 'update')
  return denied ? { error: denied } : { session }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff()
  if (error) return error
  const p = patchSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await updateSchool((await params).id, p.data as never)
  if (!r.ok) return r.status === 404 ? errors.notFound('School') : errors.conflict(r.message ?? '')
  return successResponse({ ok: true })
}

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error } = await staff()
  if (error) return error
  const p = z.object({ intoId: z.string().min(1) }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await mergeSchools((await params).id, p.data.intoId)
  if (!r.ok) return r.status === 404 ? errors.notFound('School') : errors.badRequest(r.message ?? '')
  return successResponse(r.value)
}
