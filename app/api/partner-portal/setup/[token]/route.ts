/**
 * GET  /api/partner-portal/setup/[token] — partners B1: is this password link still good? (first name + partner name only)
 * POST { password } — the partner person chooses the password (link used once). No sign-in; rate-limited.
 */
import type { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { MINUTE, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { outcome } from '@/lib/partners/http'
import { passwordProblem } from '@/lib/security/password-policy'
import { linkInfo, useLink } from '@/lib/partner-portal/staff'

export async function GET(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`partner-setup:ip:${requestIp(request)}`, 30, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const info = await linkInfo((await params).token)
  if (!info) return errors.notFound('Link')
  return successResponse({ name: info.name.split(' ')[0], partner: info.partner, loginHint: info.phone ? `•••${info.phone.slice(-3)}` : info.login.replace(/^(.).*(@.*)$/, '$1•••$2') })
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ token: string }> }) {
  const limited = await rateLimit(`partner-setup:ip:${requestIp(request)}`, 30, 10 * MINUTE)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  const body = (await request.json().catch(() => null)) as { password?: unknown } | null
  const password = String(body?.password ?? '')
  // a partner person sees names of children and (the manager) money between us: the staff rule, not the family one
  const weak = passwordProblem('PARTNER', password)
  if (weak) return errors.badRequest(`${weak.en} · ${weak.ar}`)
  const { token } = await params
  const info = await linkInfo(token)
  if (info?.phone && password.replace(/\D/g, '') === info.phone.replace(/\D/g, '')) return errors.badRequest('Do not use your phone number as the password · متستخدمش رقم الموبايل كباسورد')
  return outcome(await useLink(token, password), 'Password saved · الباسورد اتحفظ')
}
