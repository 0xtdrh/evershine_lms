/** Instructor access settings — GET (staff), PUT { finishedGroupDays?, backDays? } (Super Admin / Admin).
 *  S2065: backDays = how many days back an instructor may still record attendance (AppSetting `attendance.teacherBackDays`). */

import { checkPermission } from '@/lib/rbac'
import type { Role } from '@prisma/client'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { forgetAllPlaces } from '@/lib/places/server'
import { getTeacherAccessSettings, saveTeacherAccessSettings } from '@/lib/teachers/access-settings'
import { teacherBackDays } from '@/lib/attendance/access'
import { setSetting } from '@/lib/settings/app-settings'

const read = async () => ({ ...(await getTeacherAccessSettings()), backDays: await teacherBackDays() })

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  return successResponse(await read())
}

export async function PUT(req: Request) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  if (!checkPermission(role, 'platform_settings', 'update')) return errors.forbidden()
  const parsed = z.object({ finishedGroupDays: z.number().int().min(0).max(365).optional(), backDays: z.number().int().min(0).max(365).optional() })
    .safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  if (parsed.data.finishedGroupDays !== undefined) {
    await saveTeacherAccessSettings({ finishedGroupDays: parsed.data.finishedGroupDays }, session.user.id)
    forgetAllPlaces()
  }
  if (parsed.data.backDays !== undefined) await setSetting('attendance.teacherBackDays', { days: parsed.data.backDays }, session.user.id)
  return successResponse(await read())
}
