/**
 * Registration د2 (owner 6/12): a student who signed up alone asks a parent to take over (lib/family/parent-link.ts).
 * GET = the pending request · POST { firstName, phone } = a new link (sent by WhatsApp) · DELETE = cancel.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse, createdResponse, errors } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { cancelParentLink, myParentLink, requestParentLink } from '@/lib/family/parent-link'
import { HOUR, rateLimit } from '@/lib/rate-limit-db'

const body = z.object({ firstName: z.string().trim().min(2).max(60), phone: z.string().trim().min(8).max(20) })

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  return successResponse(await myParentLink(f.session.user.id))
}

export async function POST(request: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  const rl = await rateLimit(`parent-link:${f.guardian.id}`, 10, HOUR)
  if (!rl.ok) return errors.rateLimited(rl.resetAt)
  const parsed = body.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const r = await requestParentLink(f.session.user.id, parsed.data as { firstName: string; phone: string })
  if (!r.ok) return r.status === 403 ? errors.forbidden(r.message) : r.status === 409 ? errors.conflict(r.message ?? '') : errors.badRequest(r.message ?? '')
  return createdResponse(r.value)
}

export async function DELETE() {
  const f = await familySession()
  if (f.error) return f.error
  await cancelParentLink(f.session.user.id)
  return successResponse({ ok: true })
}
