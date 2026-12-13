/**
 * The signed-in person's effective permissions + menu order — shared by GET /api/me/permissions and (S331, speed)
 * the dashboard layout, which sends them WITH the page so screens do not wait for a second request before they ask
 * for their data.
 */
import { prisma } from '@/lib/prisma'
import { getSetting } from '@/lib/settings/app-settings'
import { loadPlaces } from '@/lib/places/server'
import { cleanNavOrderSetting, hubOrder, type HubKey } from '@/lib/navigation/sections'
import { DEFAULT_PERMISSION_MATRIX, getAllowedActions, normalizeRole, type AcademicResource, type Action } from '@/lib/rbac'

export interface MyPermissions { role: string; permissions: Record<string, Action[]>; hubOrder: HubKey[]; /** every place (some company-wide screens refuse anyone else): buttons are hidden with it */ allPlaces: boolean }

/** null = not a known role (the route answers 403) */
export async function myPermissions(user: { id: string; role: string }): Promise<MyPermissions | null> {
  const role = normalizeRole(user.role)
  if (!role) return null
  const resources = Object.keys(DEFAULT_PERMISSION_MATRIX[role]) as AcademicResource[]
  const permissions: Record<string, Action[]> = {}
  for (const resource of resources) permissions[resource] = getAllowedActions(role, resource)
  const me = await prisma.user.findUnique({ where: { id: user.id }, select: { jobTitleId: true } }).catch(() => null) as { jobTitleId: string | null } | null
  const order = hubOrder(role, me?.jobTitleId ?? null, cleanNavOrderSetting(await getSetting('nav.order', { titles: {} }).catch(() => null)))
  const allPlaces = (await loadPlaces({ id: user.id, role }).catch(() => null))?.all ?? false
  return { role, permissions, hubOrder: order, allPlaces }
}
