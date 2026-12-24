/**
 * S2426 (owner 24/12): extras from the portal.
 * GET — what this partner may ask for + its requests.
 * POST { action: 'order', key, quantity, wantedOn?, campusId?, note? } (manager / coordinator) | { action: 'accept' | 'decline' (manager) | 'cancel', id }
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { ask, refuse } from '@/lib/partner-portal/http'
import { outcomeStrict as outcome } from '@/lib/partners/http'
import { answerAddon, orderAddon, portalAddons } from '@/lib/partners/addons'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  return successResponse(await portalAddons(ctx))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview) return refuse('PREVIEW', 'A look only · معاينة بس')
  const limited = await rateLimit(`pp-addon:${ctx.userId}`, 30, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  if (b.action === 'order') return outcome(await orderAddon(ctx, b), 'Sent — we send you the price · اتبعت — هنبعتلكم السعر')
  if (['accept', 'decline', 'cancel'].includes(String(b.action))) return outcome(await answerAddon(ctx, b.id, b.action), 'Done · تمام')
  return errors.badRequest('Unknown action · الإجراء ده مش معروف')
}
