/** GET (student_requests:read) / PUT (student_requests:approve) — the freeze / stop rules (lib/student-requests/rules.ts). */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { settingsSchema } from '@/lib/student-requests/rules'
import { getRequestSettings, saveRequestSettings } from '@/lib/student-requests/engine'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'student_requests', 'read')
  if (denied) return denied
  return successResponse(await getRequestSettings())
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'student_requests', 'approve')
  if (denied) return denied
  const p = settingsSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  await saveRequestSettings(p.data as never, session.user.id)
  return successResponse(p.data)
}
