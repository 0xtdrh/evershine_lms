/** Partners B1: the first lines of every portal API — who is asking (and a refusal in the portal's own words). */
import type { NextRequest } from 'next/server'
import { errorResponse } from '@/lib/api-response'
import { portalCtx, type PortalCtx } from './server'

const WHY: Record<string, string> = {
  UNAUTHORIZED: 'Sign in first · سجّل الدخول الأول',
  NO_PARTNER: 'This account is not tied to a partner · الحساب ده مش مربوط بجهة',
  PARTNER_CLOSED: 'This partner is closed · الجهة دي مقفولة',
  FORBIDDEN: 'Not allowed · مش مسموح',
  NOT_FOUND: 'Not found · مش موجود',
}

export async function ask(request: NextRequest): Promise<{ ctx: PortalCtx; error?: undefined } | { ctx?: undefined; error: Response }> {
  const r = await portalCtx(request.nextUrl.searchParams.get('as'))
  if (r.ok) return { ctx: (r as { ctx: PortalCtx }).ctx }
  const f = r as { status: number; code: string }
  return { error: errorResponse(f.code, WHY[f.code] ?? WHY.FORBIDDEN, f.status) }
}

export const refuse = (code: string, message: string, status = 403) => errorResponse(code, message, status)
