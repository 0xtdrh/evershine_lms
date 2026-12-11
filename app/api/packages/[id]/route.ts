/** Packages batch: one package (for the print page). partners:read; our cost / floor / profit only with partner_finance:read. */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { getPackage } from '@/lib/packages/engine'

export async function GET(_r: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'partners', 'read')
  if (denied) return denied
  const p = await getPackage((await params).id)
  if (!p) return errors.notFound('Package')
  const partner = await prisma.partner.findUnique({ where: { id: p.partnerId }, select: { name: true } })
  const out = { ...p, partner: partner?.name ?? '' }
  return successResponse(checkPermission(role, 'partner_finance', 'read') ? out : { ...out, floor: null, cost: null, profit: null, marginPct: null, note: null, lines: p.lines.map((l) => ({ ...l, minPrice: null, unitCost: null })) })
}
