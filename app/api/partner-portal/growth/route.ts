/**
 * Partners B3: the portal's «registration» screen + notices + requests to TechNova.
 * GET  — the body's own list (mobiles masked), «students you brought», notices, its requests.
 * POST { action: 'lead', kind, childName, phone, birthDate?, parentName?, className?, note?, groupId? }
 *      | { action: 'classList', data (base64 .xlsx), check? } | { action: 'ask', kind, text } | { action: 'notice.read', id }
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { outcome } from '@/lib/partners/http'
import { addLead, portalGrowth, readNotice, sendAsk, uploadClassList } from '@/lib/partner-portal/growth'
import { demoGrowth } from '@/lib/partner-portal/demo'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.demo) return successResponse(demoGrowth(ctx.demo))
  await portalLog(ctx, 'REGISTER')
  return successResponse(await portalGrowth(ctx))
}

export async function POST(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview) return refuse('PREVIEW', 'A look only · معاينة بس')
  const limited = await rateLimit(`pp-growth:${ctx.userId}`, 60, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  switch (b.action) {
    case 'lead': return outcome(await addLead(ctx, b.kind, b), 'Sent — our team will call the family · اتبعت — فريقنا هيكلّم العيلة')
    case 'classList': return outcome(await uploadClassList(ctx, b.data, b.check === true), 'Done · تم')
    case 'ask': return outcome(await sendAsk(ctx, b.kind, b.text), 'Sent · اتبعت')
    case 'notice.read': return outcome(await readNotice(ctx, b.id), 'Saved · اتحفظ')
    default: return errors.badRequest('Unknown action · الإجراء ده مش معروف')
  }
}
