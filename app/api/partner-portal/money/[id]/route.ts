/**
 * Partners B2: one statement in the portal.
 * GET  — the statement with «how it was computed», payments, the partner's objections and transfer pictures.
 * POST { action: 'object', text } | { action: 'received', paymentId } (S819) | { action: 'proof', amount, method, paidOn, reference?, fileName, mime, file (base64) }
 */
import { clientIpFrom } from '@/lib/http/client-ip'
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit } from '@/lib/rate-limit-db'
import { ask, refuse } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { outcome, outcomeStrict } from '@/lib/partners/http'
import { moneyAllowed, objectStatement, portalStatement, sendProof } from '@/lib/partner-portal/money'
import { demoMoney } from '@/lib/partner-portal/demo'
import { PROOF_MAX_BYTES } from '@/lib/partner-portal/money-rules'

type Ctx = { params: Promise<{ id: string }> }

export async function GET(request: NextRequest, { params }: Ctx) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!(await moneyAllowed(ctx))) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const { id } = await params
  if (ctx.demo) return successResponse(demoMoney().one)
  const s = await portalStatement(ctx, id)
  if (!s) return errors.notFound('Statement')
  await portalLog(ctx, 'STATEMENT', s.number)
  return successResponse(s)
}

export async function POST(request: NextRequest, { params }: Ctx) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (ctx.preview) return refuse('PREVIEW', 'A look only · معاينة بس')
  if (!(await moneyAllowed(ctx))) return refuse('NO_SCREEN', 'This screen is not part of your portal · الشاشة دي مش في بوابتك')
  const limited = await rateLimit(`pp-money:${ctx.userId}`, 20, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const { id } = await params
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  // S819: the manager confirms money TechNova paid (once, with the device and IP)
  if (b.action === 'received') return outcomeStrict(await (await import('@/lib/partner-portal/receipts')).confirmReceived(ctx, b.paymentId, request.headers.get('user-agent'), clientIpFrom(request.headers)), 'Thank you · شكراً')
  if (b.action === 'object') return outcome(await objectStatement(ctx, id, b.text), 'Sent · اتبعت')
  if (b.action === 'proof') {
    const raw = typeof b.file === 'string' ? b.file : ''
    // base64 is 4/3 of the bytes: refuse a huge body before decoding it
    if (!raw || raw.length > Math.ceil(PROOF_MAX_BYTES / 3) * 4 + 8) return errors.badRequest('The file is empty or above 3 MB · الملف فاضي أو أكبر من 3 ميجا')
    let data: Uint8Array
    try { data = new Uint8Array(Buffer.from(raw, 'base64')) } catch { return errors.badRequest('The file could not be read · الملف ماتقراش') }
    return outcome(await sendProof(ctx, id, { amount: b.amount, method: b.method, paidOn: b.paidOn, reference: b.reference, fileName: b.fileName, mime: b.mime, data }), 'Sent · اتبعت')
  }
  return errors.badRequest('Unknown action · الإجراء ده مش معروف')
}
