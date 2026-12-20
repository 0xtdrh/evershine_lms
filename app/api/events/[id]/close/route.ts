/**
 * Close a finished event. events:approve
 * GET  → what is still open before closing (unpaid money, children with no attendance tick, families still waiting)
 * POST → stamps, participation certificates, team pay { tellWaiting?: boolean (default yes) }
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { closePreview } from '@/lib/events/closing'
import { closeEvent } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'
import { withMonthLock } from '@/lib/month-close/with-lock'

type Ctx = { params: Promise<{ id: string }> }
const body = z.object({ tellWaiting: z.boolean().default(true) })

export async function GET(_: NextRequest, { params }: Ctx) {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await closePreview(user!, (await params).id)) } catch (e) { return fail(e) }
}

export const POST = withMonthLock(async (req: NextRequest, { params }: Ctx) => {
  const { error, user } = await staff('approve')
  if (error) return error
  try { return successResponse(await closeEvent(user!, (await params).id, body.parse(await req.json().catch(() => ({})))), 'Closed') } catch (e) { return fail(e) }
})
