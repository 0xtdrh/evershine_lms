/** GET/PUT /api/pickup/settings — S638: on/off, pickup age (owner: 8), minutes before «nobody came». GET staff; PUT platform_settings:update. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { pickupSettingsSchema } from '@/lib/pickup/rules'
import { pickupOnForGroup, pickupSettings, savePickupSettings } from '@/lib/pickup/engine'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  // ?groupId= → also «is pickup used for this group» (the «session over» button)
  const groupId = request.nextUrl.searchParams.get('groupId')
  return successResponse({ ...(await pickupSettings()), ...(groupId ? { onHere: await pickupOnForGroup(groupId) } : {}) })
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'platform_settings', 'update')) return errors.forbidden()
  const p = pickupSettingsSchema.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  return successResponse(await savePickupSettings(p.data, session.user.id))
}
