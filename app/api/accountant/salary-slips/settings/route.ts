/** Salary settings — GET (staff with salaries:read + instructors), PUT { teacherSeesOwnSlips } (Super Admin / Admin). */

import { ownRightOnly } from '@/lib/approvals/engine'
import type { Role } from '@prisma/client'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { getSalarySettings, saveSalarySettings } from '@/lib/salaries/settings'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  if (role !== 'TEACHER' && !checkPermission(role, 'salaries', 'read')) return errors.forbidden()
  return successResponse(await getSalarySettings())
}

export async function PUT(req: Request) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  if (!checkPermission(role, 'salaries', 'approve')) return errors.forbidden()
  try { await ownRightOnly(session.user, 'salaries:approve') } catch (e) { return errors.forbidden((e as Error).message) } // S2683: not for a stand-in
  const parsed = z.object({ teacherSeesOwnSlips: z.boolean() }).safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  await saveSalarySettings({ teacherSeesOwnSlips: parsed.data.teacherSeesOwnSlips }, session.user.id)
  return successResponse(await getSalarySettings())
}
