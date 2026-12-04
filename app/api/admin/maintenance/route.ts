/** Step 2 (owner 5/12): switch maintenance mode on / off (Super Admin only). Security alert on every change. */
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { OFF, isActive, type MaintenanceState } from '@/lib/maintenance/rules'
import { securityAlert } from '@/lib/security/alerts'

export const dynamic = 'force-dynamic'

const schema = z.object({
  on: z.boolean(),
  messageAr: z.string().trim().max(300).optional().nullable(),
  messageEn: z.string().trim().max(300).optional().nullable(),
  until: z.string().datetime({ offset: true }).optional().nullable(),
})

async function sa() {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  if (session.user.role !== 'SUPER_ADMIN') return { error: errors.forbidden() }
  return { id: session.user.id }
}

export async function GET() {
  const u = await sa(); if ('error' in u) return u.error
  const s = await getSetting<MaintenanceState>('maintenance.settings', OFF)
  return successResponse({ ...s, active: isActive(s) })
}

export async function PUT(request: Request) {
  const u = await sa(); if ('error' in u) return u.error
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = parsed.data
  const s: MaintenanceState = { on: v.on, messageAr: v.messageAr ?? null, messageEn: v.messageEn ?? null, until: v.until ?? null, startedAt: v.on ? new Date().toISOString() : null }
  await setSetting('maintenance.settings', s, u.id)
  await securityAlert('MAINTENANCE', { actorId: u.id, text: v.on ? 'Maintenance mode ON' : 'Maintenance mode OFF', textAr: v.on ? 'وضع الصيانة اشتغل' : 'وضع الصيانة اتقفل' })
  return successResponse({ ...s, active: isActive(s) }, v.on ? 'Maintenance on · الصيانة اشتغلت' : 'Maintenance off · الصيانة اتقفلت')
}
