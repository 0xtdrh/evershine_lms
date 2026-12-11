/**
 * Partners B4 (staff): one partner's card.
 * GET  — health + reasons, key numbers, renewal, places with the transport allowance (partners:read);
 *        what it brings in only with partner_finance:read. ?ending=1 = the steps before closing. ?contract=1 = the draft.
 * POST { action } — area { area, exclusive } | transport { campusId, amount } (partners:update)
 *        | close { reason } (partners:delete = the managers)
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { outcome } from '@/lib/partners/http'
import { closePartner, contractDraftFor, endingState, partnerCard, saveArea, saveTransport } from '@/lib/partners/health'

type Ctx = { params: Promise<{ id: string }> }
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export async function GET(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'partners', 'read')
  if (denied) return denied
  const { id } = await params
  const q = request.nextUrl.searchParams
  if (q.get('ending')) { const st = await endingState(id); return st ? successResponse(st) : errors.notFound('Partner') }
  if (q.get('contract')) { const c = await contractDraftFor(id); return c ? successResponse(c) : errors.notFound('Partner') }
  const card = await partnerCard(id, !requirePermission(role, 'partner_finance', 'read'))
  return card ? successResponse(card) : errors.notFound('Partner')
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  // the permission first: a person with no partners right must not learn which ids exist
  const none = requirePermission(role, 'partners', 'update'); if (none) return none
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return errors.notFound('Partner')
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  switch (b.action) {
    case 'area': { const no = requirePermission(role, 'partners', 'update'); if (no) return no; return outcome(await saveArea(id, b.area, b.exclusive), 'Saved · اتحفظ') }
    case 'transport': { const no = requirePermission(role, 'partners', 'update'); if (no) return no; return outcome(await saveTransport(session.user.id, id, str(b.campusId), b.amount), 'Saved · اتحفظ') }
    case 'close': { const no = requirePermission(role, 'partners', 'delete'); if (no) return no; return outcome(await closePartner(session.user.id, id, b.reason), 'The partner is closed · الشريك اتقفل') }
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
