/** S2765 «المطبوعات»: GET the papers + who signs + the check sheet · PUT signatures / stamp · PATCH what one paper carries (platform_settings:update) · POST «I printed it» (documents:read). */
import { NextRequest } from 'next/server'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { printsBoard, PrintError, saveCheck, savePaper, savePrints } from '@/lib/prints/engine'
import { checkSchema, onePaperSchema, savePrintsSchema } from '@/lib/prints/rules'

export const dynamic = 'force-dynamic'
const fail = (e: unknown) => (e instanceof PrintError ? Response.json({ success: false, error: { code: e.code, message: e.message } }, { status: e.status }) : errors.internal())
async function gate(resource: 'documents' | 'platform_settings', action: 'read' | 'update') {
  const { session, error } = await requireSession()
  if (error || !session) return { err: error!, me: null }
  const denied = requirePermission(session.user.role as never, resource, action)
  return denied ? { err: denied, me: null } : { err: null, me: { id: session.user.id as string, role: session.user.role as string } }
}
export async function GET() {
  const g = await gate('documents', 'read'); if (!g.me) return g.err
  try { return successResponse(await printsBoard(g.me)) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest) {
  const g = await gate('platform_settings', 'update'); if (!g.me) return g.err
  const p = savePrintsSchema.safeParse(await req.json().catch(() => null)); if (!p.success) return errors.validation(p.error)
  try { return successResponse(await savePrints(p.data, g.me.id)) } catch (e) { return fail(e) }
}
export async function PATCH(req: NextRequest) {
  const g = await gate('platform_settings', 'update'); if (!g.me) return g.err
  const p = onePaperSchema.safeParse(await req.json().catch(() => null)); if (!p.success) return errors.validation(p.error)
  try { return successResponse(await savePaper(p.data.paper, p.data.set, g.me.id)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest) {
  const g = await gate('documents', 'read'); if (!g.me) return g.err
  const p = checkSchema.safeParse(await req.json().catch(() => null)); if (!p.success) return errors.validation(p.error)
  try { return successResponse(await saveCheck(g.me, p.data as Parameters<typeof saveCheck>[1])) } catch (e) { return fail(e) }
}
