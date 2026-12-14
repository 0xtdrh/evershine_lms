/**
 * Partners B4 (staff): every partner's colour + the areas (partners:read).
 * GET ?transport=YYYY-MM(&partner=<id>) = who is owed what for trips to partner places (partner_finance:read).
 * PUT { areas } = the list of areas (partners:delete = the managers).
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { partnersHealth, saveAreas, transportReport } from '@/lib/partners/health'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const ym = request.nextUrl.searchParams.get('transport')
  if (ym) {
    const no = requirePermission(role, 'partner_finance', 'read'); if (no) return no
    const r = await transportReport(ym, request.nextUrl.searchParams.get('partner'))
    return r ? successResponse(r) : errors.badRequest('Choose a month · اختار شهر')
  }
  const denied = requirePermission(role, 'partners', 'read')
  if (denied) return denied
  return successResponse(await partnersHealth())
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'delete')
  if (denied) return denied
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  return successResponse({ areas: await saveAreas(session.user.id, b.areas) }, 'Saved · اتحفظ')
}
