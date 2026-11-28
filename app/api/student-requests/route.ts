/**
 * Phase 2 (owner 28/11): freeze / stop / change requests (lib/student-requests).
 * GET  ?status=OPEN|FROZEN|ALL — staff list (student_requests:read, places-limited).
 * POST — the parent (or an independent adult student) sends a request.
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, createdResponse, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestSchema } from '@/lib/student-requests/rules'
import { createRequest, staffRequests } from '@/lib/student-requests/engine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'student_requests', 'read')
  if (denied) return denied
  return successResponse(await staffRequests(session.user, { status: req.nextUrl.searchParams.get('status') ?? 'OPEN' }))
}

export async function POST(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = requestSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  const r = await createRequest(session.user, p.data as never)
  if (!r.ok) return r.status === 403 ? errors.forbidden(r.message ?? '') : errors.conflict(r.message ?? '')
  return createdResponse(r.value)
}
