/** KITS STAGE 1: shared route helpers for /api/inventory/* (session + permission + module switch + errors). */
import type { Role } from '@prisma/client'
import { errorResponse, errors } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { requestPlaces } from '@/lib/places/server'
import { InvError } from './engine'

export type InvAction = 'read' | 'create' | 'update' | 'delete' | 'export' | 'approve'

/** `module: false` = works even while the module is switched off (the settings card). */
export async function invGate(action: InvAction, opts: { module?: boolean; campusId?: string | null } = {}) {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, 'inventory', action)
  if (denied) return { error: denied }
  if (opts.module !== false && !(await (await import('@/lib/platform/settings')).isModuleOn('inventory')))
    return { error: errorResponse('MODULE_OFF', 'Kits & tools stock is switched off · مخزون الكيتات مقفول من تشغيل الأنظمة', 403) }
  const user = { id: session.user.id, role: session.user.role as string }
  return { user, places: await requestPlaces(user, opts.campusId ?? null) }
}

export function invFailure(e: unknown) {
  if (e instanceof InvError) {
    if (e.status === 404) return errorResponse(e.code, e.message, 404)
    return errorResponse(e.code, e.message, e.status)
  }
  console.error('[inventory]', e)
  return errors.internal()
}

export const body = async (r: Request) => r.json().catch(() => null)
