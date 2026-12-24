/**
 * S2411 + S2405 (owner 24/12): one partner's settings card.
 * GET  — every choice with where it comes from (company / kind / this partner) + the months' messages already sent (partners:read)
 * PUT  { reports?, attendance?, … } — this partner's own layer (every section of SPECS); a key left out = «as the company / its kind» (partners:update)
 * POST { action: 'sendReport', month: 'YYYY-MM' } — send the month's message now, even if it went before (partners:update)
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { prisma } from '@/lib/prisma'
import { partnerPrefsView, savePartnerLayer } from '@/lib/partners/settings'
import { reportSends, sendMonthReport } from '@/lib/partner-portal/report-send'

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
  const [view, sends] = await Promise.all([partnerPrefsView(g.id), reportSends(g.id)])
  return successResponse({ ...view, sends })
}

export async function PUT(request: NextRequest, { params }: Ctx) {
  const g = await gate('update', params)
  if ('no' in g) return g.no
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  await savePartnerLayer(g.id, b)
  return successResponse(await partnerPrefsView(g.id), 'Saved · اتحفظ')
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const g = await gate('update', params)
  if ('no' in g) return g.no
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  if (b.action !== 'sendReport') return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  const ym = typeof b.month === 'string' && /^\d{4}-(0[1-9]|1[0-2])$/.test(b.month) ? b.month : null
  if (!ym) return errors.badRequest('Choose a month · اختار شهر')
  const r = await sendMonthReport(g.id, ym, { force: true })
  if (!r) return errors.badRequest('Nothing to send for that month (no sessions and no statement) · مفيش حاجة تتبعت للشهر ده (مفيش حصص ولا كشف)')
  return successResponse(r, r.told ? 'Sent · اتبعت' : 'Saved, but the partner has no manager account to tell · اتسجل، بس الشريك ماعندوش حساب مدير يتبلّغ')
}
