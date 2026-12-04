/**
 * Owner 5/12 — the owner's daily WhatsApp summary.
 * GET: the text + settings + ready WhatsApp links · POST: send now · PUT: settings (on / off, mobiles). Super Admin only.
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { ownerSummaryPreview, saveOwnerSummarySettings, sendOwnerSummary } from '@/lib/owner-summary/engine'
import { ownerSummarySchema } from '@/lib/owner-summary/rules'

async function owner() {
  const s = await auth()
  if (!s?.user) return { error: errors.unauthorized(), id: '' }
  if (s.user.role !== 'SUPER_ADMIN') return { error: errors.forbidden(), id: '' }
  return { error: null, id: s.user.id as string }
}

export async function GET() {
  const o = await owner()
  if (o.error) return o.error
  try { return successResponse(await ownerSummaryPreview()) } catch (e) { console.error('[OWNER_SUMMARY]', e); return errors.internal() }
}

export async function POST() {
  const o = await owner()
  if (o.error) return o.error
  try { return successResponse(await sendOwnerSummary({ force: true })) } catch (e) { console.error('[OWNER_SUMMARY]', e); return errors.internal() }
}

export async function PUT(req: NextRequest) {
  const o = await owner()
  if (o.error) return o.error
  const body = ownerSummarySchema.partial().safeParse(await req.json().catch(() => null))
  if (!body.success) return errors.validation(body.error as never)
  try { return successResponse(await saveOwnerSummarySettings(o.id, body.data)) } catch (e) { console.error('[OWNER_SUMMARY]', e); return errors.internal() }
}
