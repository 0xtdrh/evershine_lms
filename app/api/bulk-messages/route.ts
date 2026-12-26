/**
 * Batch B (owner 5/12): bulk WhatsApp. GET ?kind=&groupId=&campusId=&text= = the families + filled message (preview);
 * POST { kind, groupId?, campusId?, text, studentIds } = send to the ticked families (bulk_messages:create, own places).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { listSchema, sendSchema } from '@/lib/bulk-messages/rules'
import { BulkError, previewBulk, sendBulk } from '@/lib/bulk-messages/engine'

function fail(e: unknown) {
  if (e instanceof BulkError) return errorResponse(e.code, e.message, e.status)
  console.error('[BULK_MESSAGES]', e)
  return errors.internal()
}

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'bulk_messages', 'read')) return errors.forbidden()
  const sp = req.nextUrl.searchParams
  const parsed = listSchema.safeParse({ kind: sp.get('kind'), groupId: sp.get('groupId') || undefined, campusId: sp.get('campusId') || undefined, ids: sp.get('ids') || undefined })
  if (!parsed.success) return errors.badRequest('Pick a list · اختار القايمة')
  try {
    return successResponse(await previewBulk(session.user, { ...parsed.data, text: sp.get('text')?.slice(0, 1000) || undefined } as never))
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'bulk_messages', 'create')) return errors.forbidden()
  const parsed = sendSchema.safeParse(await req.json().catch(() => ({})))
  if (!parsed.success) return errors.badRequest('Write the message (5+ letters) and tick at least one family (at most 300) · اكتب الرسالة (5 حروف على الأقل) وعلّم عيلة واحدة على الأقل (300 بالكتير)')
  try {
    return successResponse(await sendBulk(session.user, parsed.data as never))
  } catch (e) { return fail(e) }
}
