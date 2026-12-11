/**
 * Partners B3 (staff): what one partner sent us and what we tell it.
 * GET  — its children (with the mobiles), «students it brought» + the incentive, notices (partners:read);
 *        ?report=YYYY-MM(&kind=impact) = the same report the body sees.
 * POST { action } — lead.set { id, status, registration? } | notice { title, body } (partners:update)
 *        | settings { settings } (partners:delete = the managers)
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { outcome } from '@/lib/partners/http'
import { impactReport, monthReport, saveGrowthSettings, sendNotice, setLead, staffGrowth } from '@/lib/partner-portal/growth'

type Ctx = { params: Promise<{ id: string }> }
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export async function GET(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'read')
  if (denied) return denied
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return errors.notFound('Partner')
  const q = request.nextUrl.searchParams
  if (q.get('report')) {
    const data = q.get('kind') === 'impact' ? await impactReport(id, q.get('report')) : await monthReport(id, q.get('report'))
    return data ? successResponse(data) : errors.notFound('Report')
  }
  return successResponse(await staffGrowth(id))
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role as Role
  const { id } = await params
  if (!(await prisma.partner.count({ where: { id } }))) return errors.notFound('Partner')
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  switch (b.action) {
    case 'lead.set': { const no = requirePermission(role, 'partners', 'update'); if (no) return no; return outcome(await setLead(session.user.id, id, str(b.id), b.status, b.registration), 'Saved · اتحفظ') }
    case 'notice': { const no = requirePermission(role, 'partners', 'update'); if (no) return no; return outcome(await sendNotice(session.user.id, b.all === true ? null : id, { title: b.title, body: b.body, coop: b.coop }), 'Sent · اتبعت') }
    case 'settings': { const no = requirePermission(role, 'partners', 'delete'); if (no) return no; return successResponse(await saveGrowthSettings(session.user.id, b.settings), 'Saved · اتحفظ') }
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
