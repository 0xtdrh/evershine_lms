/** Batch 4: the partner's Events screen. GET · POST { action: PROPOSE | RATE }. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { fail } from '@/lib/events/http'
import { portalEvents, propose, rateUs } from '@/lib/events/partner-portal'

export async function GET(req: NextRequest) {
  const { ctx, error } = await ask(req)
  if (error) return error
  try { await portalLog(ctx!, 'EVENTS'); return successResponse(await portalEvents(ctx!)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest) {
  const { ctx, error } = await ask(req)
  if (error) return error
  try {
    const b = ((await req.json().catch(() => null)) ?? {}) as { action?: string; eventId?: string }
    return successResponse(b.action === 'RATE' ? await rateUs(ctx!, String(b.eventId ?? ''), b) : await propose(ctx!, b))
  } catch (e) { return fail(e) }
}
