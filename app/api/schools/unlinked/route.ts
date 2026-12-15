/**
 * 9-ج: school names written as text on students and not linked yet. GET (students:read) — grouped by key with counts.
 * POST { name, type?, area? } (students:update) — make it a school (or use the one with that key) and link every student who wrote it.
 */

import { NextRequest } from 'next/server'
import { z } from 'zod'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { SCHOOL_TYPES } from '@/lib/schools/rules'
import { linkWrittenName, unlinkedNames } from '@/lib/schools/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  // NB46 (owner 15/12): school numbers are sales data → the CRM team only (instructors and accountants are refused)
  const denied = requirePermission(session.user.role as Role, 'students', 'read') ?? requirePermission(session.user.role as Role, 'crm', 'read')
  if (denied) return denied
  return successResponse(await unlinkedNames(session.user))
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'students', 'update')
  if (denied) return denied
  const p = z.object({ name: z.string().trim().min(2).max(160), type: z.enum(SCHOOL_TYPES).optional(), area: z.string().trim().max(120).optional().nullable(), city: z.string().trim().max(80).optional().nullable() }).safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await linkWrittenName(session.user, p.data.name, { type: p.data.type as never, area: p.data.area ?? null, city: p.data.city ?? null })
  if (!r.ok) return errors.badRequest(r.message ?? '')
  return successResponse(r.value)
}
