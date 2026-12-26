/** S2798: the child's read-only link. GET mine · POST { days, guardianId? } make / renew · DELETE ?link= stop. A parent for his child; staff with contact_logs:create. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { LINK_DAYS, LinkError, linksOf, makeLink, stopLink } from '@/lib/child-link/engine'

export const dynamic = 'force-dynamic'
type P = { params: Promise<{ id: string }> }
const body = z.object({ days: z.number().refine((d) => (LINK_DAYS as readonly number[]).includes(d), 'Days · الأيام'), guardianId: z.string().max(40).nullish() })
async function run(p: P, f: (u: { id: string; role: string; campusId?: string | null }, id: string) => Promise<unknown>) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  try { return successResponse((await f({ id: session.user.id, role: session.user.role, campusId: session.user.campusId }, (await p.params).id)) ?? {}) }
  catch (e) { if (e instanceof LinkError) return errorResponse(e.code, e.message, e.status); console.error('[CHILD_LINK]', e); return errors.internal() }
}
export const GET = (_r: NextRequest, p: P) => run(p, linksOf)
export async function POST(req: NextRequest, p: P) {
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  return run(p, (u, id) => makeLink(u, id, v.data.days, v.data.guardianId ?? null))
}
export const DELETE = (req: NextRequest, p: P) => run(p, (u, id) => stopLink(u, id, req.nextUrl.searchParams.get('link') ?? ''))
