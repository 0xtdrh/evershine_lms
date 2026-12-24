/**
 * S2426: one partner's extras. GET — its requests (partners:read).
 * POST { id, action: 'quote' | 'refuse' | 'done', price?, quantity?, answer?, doneOn? } (partners:update).
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { outcome } from '@/lib/partners/http'
import { staffAddonAction, staffAddons } from '@/lib/partners/addons'

type Ctx = { params: Promise<{ id: string }> }
async function gate(perm: 'read' | 'update', params: Ctx['params']) {
  const { session, error } = await requireSession()
  if (error || !session) return { no: error! }
  const denied = requirePermission(session.user.role as Role, 'partners', perm)
  if (denied) return { no: denied }
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return { no: errors.notFound('Partner') }
  return { id, userId: session.user.id }
}

export async function GET(_r: NextRequest, { params }: Ctx) {
  const g = await gate('read', params)
  if ('no' in g) return g.no
  return successResponse(await staffAddons(g.id))
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const g = await gate('update', params)
  if ('no' in g) return g.no
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  return outcome(await staffAddonAction(g.userId, g.id, String(b.id ?? ''), b), 'Saved · اتحفظ')
}
