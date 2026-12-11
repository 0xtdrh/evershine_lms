/**
 * Partners B2-b: family money in the portal — ONLY while the deal says the body collects (owner 11/12).
 * GET  — unpaid invoices of the children in the body's groups + the payments it noted.
 * POST { invoiceId, amount, method, paidOn } — «I received this»: waits for TechNova to confirm (then the family gets our receipt).
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { outcome } from '@/lib/partners/http'
import { noteCollection, portalCollect } from '@/lib/partner-portal/ops'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.demo) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const d = await portalCollect(ctx)
  if (!d) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  await portalLog(ctx, 'COLLECT')
  return successResponse(d)
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview) return refuse('PREVIEW', 'A look only · معاينة بس')
  const limited = await rateLimit(`pp-collect:${ctx.userId}`, 60, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  return outcome(await noteCollection(ctx, b.invoiceId, { amount: b.amount, method: b.method, paidOn: b.paidOn }), 'Noted — TechNova will confirm · اتسجّلت — TechNova هتأكد')
}
