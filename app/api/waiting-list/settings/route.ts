/** How many children open a group: GET waiting_list:read · PUT platform_settings:update { defaultNeeded?, needed?: { levelId: n | null } } */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { saveWaitingSettings, waitingSettings } from '@/lib/waiting/queues'
import { waitingSettingsSchema } from '@/lib/waiting/queues-rules'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'waiting_list', 'read')
  return denied ?? successResponse(await waitingSettings())
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'platform_settings', 'update')
  if (denied) return denied
  const parsed = waitingSettingsSchema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const ids = Object.keys(parsed.data.needed ?? {})
  if (ids.length && (await prisma.level.count({ where: { id: { in: ids } } })) !== ids.length) return errors.notFound('Level')
  return successResponse(await saveWaitingSettings(parsed.data, session.user.id), 'Saved · اتحفظ')
}
