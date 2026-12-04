/**
 * 9-ج (owner 29/11): GET — the school rules + the cities (anyone signed in: the family picker needs both).
 * PUT { familiesListOnly } — managers (Super Admin / Admin / branch manager with students:update).
 */

import { checkPermission } from '@/lib/rbac'
import { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { schoolSettingsSchema } from '@/lib/schools/rules'
import { getSchoolSettings, saveSchoolSettings, schoolCities } from '@/lib/schools/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  return successResponse({ ...(await getSchoolSettings()), cities: await schoolCities() })
}

export async function PUT(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'students', 'update')
  if (denied) return denied
  if (!checkPermission(session.user.role as never, 'crm', 'approve')) return errors.forbidden('Only a manager changes this · المدير بس اللي يغيّر ده')
  const p = schoolSettingsSchema.safeParse(await req.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  await saveSchoolSettings(p.data as never, session.user.id)
  return successResponse(p.data)
}
