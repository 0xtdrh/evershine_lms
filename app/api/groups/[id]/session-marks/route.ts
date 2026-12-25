/**
 * S2478–S2485 (owner 24/12) — the marks of one held session of a group.
 *  GET  ?date=YYYY-MM-DD → the session's marks + each child in the attendance (ticks, face, «focus on it»)
 *  POST { date, entries: [{ studentId, ticks: string[], face?: HAPPY|OK|SAD|null }] } → saved (absent children skipped)
 *       + seen (S2656): a copy that waited without internet → children marked by somebody after `seen` keep the newer marks
 *  POST { date, tell: true } → the families get «what my child did today» (only the ✓ marks)
 * Writers: the group's instructor (also a partner's instructor / the substitute of that day) + managers. Secretaries read only.
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import type { Role } from '@prisma/client'
import { marksScreen, saveMarks, tellFamilies } from '@/lib/session-marks/engine'

type Ctx = { params: Promise<{ id: string }> }
const allowed = (role: string) => checkPermission(role as Role, 'session_reports', 'read')
const answer = (o: { ok: boolean; code?: string; message?: string; value?: unknown }) => {
  if (o.ok) return successResponse(o.value ?? null)
  if (o.code === 'FORBIDDEN') return errors.forbidden(o.message)
  if (o.code === 'CONFLICT') return errors.conflict(o.message ?? 'Conflict')
  return errors.badRequest(o.message ?? 'Invalid')
}

export async function GET(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const { session, error } = await requireSession()
  if (error) return error
  if (!allowed(session!.user.role)) return errors.forbidden()
  return answer(await marksScreen(session!.user, id, request.nextUrl.searchParams.get('date') ?? ''))
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { id } = await params
  const { session, error } = await requireSession()
  if (error) return error
  if (!allowed(session!.user.role)) return errors.forbidden()
  const body = (await request.json().catch(() => null)) as { date?: string; tell?: boolean; seen?: unknown; entries?: { studentId: string; ticks?: unknown; face?: unknown }[] } | null
  if (!body?.date) return errors.badRequest('date is required')
  if (body.tell) return answer(await tellFamilies(session!.user, id, body.date))
  if (!Array.isArray(body.entries)) return errors.badRequest('entries are required')
  return answer(await saveMarks(session!.user, id, body.date, body.entries.filter((e) => e && typeof e.studentId === 'string'), typeof body.seen === 'string' ? body.seen : undefined))
}
