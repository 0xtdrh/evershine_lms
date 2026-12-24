/**
 * S2411 + S556 (owner 24/12): the company's partner settings and one layer per partner kind (SCHOOL, NURSERY…).
 * GET (partners:read) · PUT { kind: null | 'SCHOOL'…, reports?, attendance?, … } (partners:delete = the managers, like the other partner rules)
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { companyPrefs, saveCompanyLayer } from '@/lib/partners/settings'
import { DEFAULT_PREFS, KIND_PRESETS, PARTNER_KINDS } from '@/lib/partners/settings-rules'

export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'read')
  if (denied) return denied
  return successResponse({ ...(await companyPrefs()), defaults: DEFAULT_PREFS, presets: KIND_PRESETS, kindList: PARTNER_KINDS })
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'delete')
  if (denied) return denied
  const b = ((await request.json().catch(() => null)) ?? {}) as Record<string, unknown>
  const kind = typeof b.kind === 'string' && b.kind ? b.kind : null
  // an unknown kind must never land on the company layer
  if (kind && !(PARTNER_KINDS as readonly string[]).includes(kind)) return errors.badRequest('Unknown partner kind · نوع شريك مش معروف')
  return successResponse(await saveCompanyLayer(session.user.id, kind, b), 'Saved · اتحفظ')
}
