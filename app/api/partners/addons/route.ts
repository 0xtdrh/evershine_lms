/**
 * S2426 (owner 24/12): the catalog of extras partners may ask for from their portal (ready prices, per kind of partner).
 * GET (partners:read) · PUT { items: Addon[] } (partners:update) — cleaned by cleanCatalog.
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { addonCatalog, saveAddonCatalog } from '@/lib/partners/addons'
import { PARTNER_KINDS } from '@/lib/partners/rules'

async function gate(perm: 'read' | 'update') {
  const { session, error } = await requireSession()
  if (error || !session) return { no: error! }
  const denied = requirePermission(session.user.role as Role, 'partners', perm)
  return denied ? { no: denied } : { userId: session.user.id }
}

export async function GET() {
  const g = await gate('read')
  if ('no' in g) return g.no
  return successResponse({ items: await addonCatalog(), kinds: PARTNER_KINDS })
}

export async function PUT(request: NextRequest) {
  const g = await gate('update')
  if ('no' in g) return g.no
  const b = ((await request.json().catch(() => null)) ?? {}) as { items?: unknown }
  return successResponse({ items: await saveAddonCatalog(g.userId, b.items) }, 'Saved · اتحفظ')
}
