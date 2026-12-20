/** Batch 4: one partner's events, its score and its logo. GET · PUT { logo: base64 | null }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import type { Role } from '@prisma/client'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { checkPermission } from '@/lib/rbac'
import { fail } from '@/lib/events/http'
import { partnerFile, saveLogo } from '@/lib/events/partner-desk'

type P = { params: Promise<{ id: string }> }
export async function GET(_: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'read')
  if (denied) return denied
  try { return successResponse(await partnerFile((await params).id, checkPermission(session.user.role as never, 'partner_finance', 'read'))) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest, { params }: P) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'partners', 'update')
  if (denied) return denied
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { logo?: unknown }
    return successResponse(await saveLogo((await params).id, typeof b.logo === 'string' ? b.logo.slice(0, 1_600_000) : null), 'Saved')
  } catch (e) { return fail(e) }
}
