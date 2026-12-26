/** S2682 / S2683: stand-ins. GET = the ones you see · POST = name one (yourself, or your people with account_management:update) · DELETE ?id = end it. */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { ApprovalError, colleagues, deputyList, endDeputy, writeDeputy } from '@/lib/approvals/engine'
import { deputySchema } from '@/lib/approvals/rules'
import { isStaffRole } from '@/lib/staff/rules'

async function who() {
  const s = await auth()
  if (!s?.user) return { err: errors.unauthorized() }
  if (!isStaffRole(s.user.role)) return { err: errors.forbidden() }
  return { user: { id: s.user.id, role: s.user.role as string } }
}
const fail = (e: unknown) => { if (e instanceof ApprovalError) return errorResponse(e.code, e.message, e.status); console.error('[DEPUTY]', e); return errors.internal() }

export async function GET(req: NextRequest) {
  const w = await who()
  if (w.err) return w.err
  // who may be chosen: names of colleagues only
  if (req.nextUrl.searchParams.get('people') === '1') return successResponse(await colleagues())
  try { return successResponse(await deputyList(w.user)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest) {
  const w = await who()
  if (w.err) return w.err
  const v = deputySchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await writeDeputy(w.user, v.data)) } catch (e) { return fail(e) }
}
export async function DELETE(req: NextRequest) {
  const w = await who()
  if (w.err) return w.err
  try { return successResponse(await endDeputy(w.user, (req.nextUrl.searchParams.get('id') ?? '').slice(0, 40))) } catch (e) { return fail(e) }
}
