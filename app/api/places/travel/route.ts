/**
 * Partners B1 (hole 1): minutes of travel between two places — the groups calendar flags an instructor whose sessions
 * are too close to get from one place to the other. GET = the list + the places (class_sections:read);
 * PUT { pairs: [{ a, b, minutes }] } = save (platform_settings:update). AppSetting `places.travel`.
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanTravel } from '@/lib/groups/schedule-calendar'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'class_sections', 'read')
  if (denied) return denied
  const [pairs, places] = await Promise.all([
    getSetting<unknown>('places.travel', { pairs: [] }),
    prisma.campus.findMany({ where: { isActive: true }, orderBy: { name: 'asc' }, select: { id: true, name: true } }),
  ])
  return successResponse({ pairs: cleanTravel(pairs), places })
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'platform_settings', 'update')
  if (denied) return denied
  const body = await request.json().catch(() => null)
  const ids = new Set((await prisma.campus.findMany({ select: { id: true } })).map((c) => c.id))
  const pairs = cleanTravel(body).filter((p) => ids.has(p.a) && ids.has(p.b))
  await setSetting('places.travel', { pairs }, session.user.id)
  return successResponse({ pairs }, 'Saved · اتحفظ')
}
