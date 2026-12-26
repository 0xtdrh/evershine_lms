/**
 * S532 (owner 24/12): the partner manager accepts the usage + privacy policy once in the portal, like the parents
 * (agreements with audience PARTNER; proof = version + IP + device in AgreementAcceptance; a new version asks again).
 * GET  — what the manager still has to accept ([] for his people, staff looking, the sample body)
 * POST { agreementId, version } — accept
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { acceptAgreement, pendingAgreements } from '@/lib/agreements/engine'
import { clientIpFrom } from '@/lib/http/client-ip'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview || ctx.demo || ctx.role !== 'MANAGER') return successResponse([])
  return successResponse(await pendingAgreements({ id: ctx.userId, role: 'PARTNER', partnerRole: ctx.role }))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview || ctx.demo || ctx.role !== 'MANAGER') return refuse('FORBIDDEN', 'Only the manager accepts · الموافقة للمدير بس')
  const b = ((await request.json().catch(() => null)) ?? {}) as { agreementId?: unknown; version?: unknown }
  if (typeof b.agreementId !== 'string' || typeof b.version !== 'number') return errors.badRequest('Choose the agreement · اختار الاتفاق')
  const r = await acceptAgreement({ agreementId: b.agreementId, version: b.version, userId: ctx.userId, role: 'PARTNER', partnerRole: ctx.role, ip: clientIpFrom(request.headers), userAgent: request.headers.get('user-agent') })
  if (!r.ok) return errors.conflict(r.message!)
  await portalLog(ctx, 'ACCEPT_POLICY')
  return successResponse({ ok: true }, 'Thank you · شكرًا')
}
