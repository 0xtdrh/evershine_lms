/**
 * S958 (owner 15/12): the partners' transport report on the staff salaries screen.
 * GET  ?month=YYYY-MM          — every instructor's trips to partner places that month + whether it is a bonus already (salaries:read)
 * POST { month, teacherId }    — turn one instructor's trips into a pay bonus (salaries:create), once per month
 * Instructors outside the person's places are left out / refused.
 */

import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { z } from 'zod'
import { prisma } from '@/lib/prisma'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { canSeeTeacher, loadPlaces } from '@/lib/places/server'
import { teacherWhere } from '@/lib/places/rules'
import { transportForSalaries, transportToBonus } from '@/lib/partners/health'
import { withMonthLock } from '@/lib/month-close/with-lock'

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'salaries', 'read')
  if (denied) return denied
  const ym = request.nextUrl.searchParams.get('month') ?? ''
  if (!MONTH.test(ym)) return errors.badRequest('month must be YYYY-MM · الشهر لازم يبقى YYYY-MM')
  const p = await loadPlaces(session.user)
  const visible = p.all ? undefined : new Set((await prisma.teacher.findMany({ where: teacherWhere(p), select: { id: true } })).map((t) => t.id))
  return successResponse(await transportForSalaries(ym, visible))
}

const body = z.object({ month: z.string().regex(MONTH), teacherId: z.string().min(1).max(40) })

export const POST = withMonthLock(async (request: NextRequest) => {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'salaries', 'create')
  if (denied) return denied
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  if (!(await canSeeTeacher(session.user, parsed.data.teacherId))) return errors.forbidden()
  const r = await transportToBonus(parsed.data.month, parsed.data.teacherId, session.user.id)
  if (r.ok === false) return errorResponse(r.code, r.message, r.code === 'NOT_FOUND' ? 404 : 409)
  return successResponse(r.value)
})
