/**
 * Partners B2-b (staff): the day-to-day with one partner.
 * GET  — requests, problems, sessions of the last 30 days with the arrival flag, the QR of each place (partners:read);
 *        + the family payments the body noted (fees:read).
 * POST { action } — decide { id, approve, answer } | issue { campusId, topic, text } | code { campusId, renew? } (partners:update)
 *        | settings { settings } (partners:delete = the managers) | collect.decide { id, accept, note?, method? } (fees:update)
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { outcome } from '@/lib/partners/http'
import { withMonthLock } from '@/lib/month-close/with-lock'
import { arrivalCode, decideCollection, decideRequest, saveOpsSettings, staffCollections, staffIssue, staffOps } from '@/lib/partner-portal/ops'

type Ctx = { params: Promise<{ id: string }> }
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export async function GET(_r: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const denied = requirePermission(role, 'partners', 'read')
  if (denied) return denied
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return errors.notFound('Partner')
  const money = checkPermission(role, 'fees', 'read')
  return successResponse({ ...(await staffOps(id)), collections: money ? await staffCollections(id) : null })
}

async function POST_(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return errors.notFound('Partner')
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const mine = async (campusId: string) => (await prisma.campus.count({ where: { id: campusId, partnerId: id } })) > 0
  switch (b.action) {
    case 'decide': { const no = requirePermission(role, 'partners', 'update'); if (no) return no; return outcome(await decideRequest(session.user.id, id, str(b.id), b.approve === true, b.answer), 'Saved · اتحفظ') }
    case 'issue': {
      const no = requirePermission(role, 'partners', 'update'); if (no) return no
      if (!(await mine(str(b.campusId)))) return errors.notFound('Place')
      return outcome(await staffIssue(session.user.id, str(b.campusId), b.topic, b.text), 'Sent to the place · اتبعت للمكان')
    }
    case 'code': {
      const no = requirePermission(role, 'partners', 'update'); if (no) return no
      if (!(await mine(str(b.campusId)))) return errors.notFound('Place')
      return successResponse({ code: await arrivalCode(str(b.campusId), b.renew === true) })
    }
    case 'settings': { const no = requirePermission(role, 'partners', 'delete'); if (no) return no; return successResponse(await saveOpsSettings(session.user.id, b.settings), 'Saved · اتحفظ') }
    case 'collect.decide': { const no = requirePermission(role, 'fees', 'update'); if (no) return no; return outcome(await decideCollection(session.user.id, id, str(b.id), b.accept === true, b.note, b.method), 'Saved · اتحفظ') }
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
// a03: confirming a collected payment writes a payment — a closed month answers 409 with the reason
export const POST = withMonthLock(POST_)
