/**
 * X02: the invited parent opens the link. No sign-in needed to read it; rate-limited.
 * GET — who invited, which children (first names), the role, whether the mobile already has an account.
 * POST { password?, lastName? } — accept: signed in (same mobile) → linked; not signed in → the account is made here.
 */

import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { passwordProblem } from '@/lib/security/password-policy'
import { acceptInvite, inviteInfo } from '@/lib/family/co-parents'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`family-join:ip:${requestIp(request)}`, 30, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const info = await inviteInfo((await params).token)
  if (!info) return errors.notFound('Invite')
  const session = await auth().catch(() => null)
  return successResponse({ ...info, signedIn: !!session?.user })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`family-join:ip:${requestIp(request)}`, 30, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const body = (await request.json().catch(() => null)) as { password?: string; lastName?: string } | null
  const session = await auth().catch(() => null)
  const password = body?.password ? String(body.password) : null
  if (!session?.user && password) {
    const weak = passwordProblem('GUARDIAN', password)
    if (weak) return errors.badRequest(`${weak.en} · ${weak.ar}`)
  }
  const r = await acceptInvite((await params).token, { userId: session?.user?.id ?? null, password, lastName: body?.lastName ? String(body.lastName).slice(0, 60) : null })
  if (!r.ok) {
    if (r.status === 410) return errors.notFound('Invite')
    if (r.status === 403) return errors.forbidden(r.message)
    if (r.status === 409) return errors.conflict(r.message ?? '')
    return errors.badRequest(r.message ?? '')
  }
  return successResponse(r.value)
}
