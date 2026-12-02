/**
 * S144: reviewing what students wrote.
 * GET  — the queue (posts + replies waiting, open reports) for this instructor (his students) / manager (his places)
 * POST { type: POST | REPLY, id, approve, note? } — share it or not
 * POST { report: id, hide, note? } — handle a report (hide the writing or keep it)
 * POST { type: 'REPLY_REPORT', id, reason } — report a reply (any viewer)
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { decide, handleReport, report, reviewQueue } from '@/lib/community/engine'
import { fail, signedIn } from '@/lib/community/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error, user } = await signedIn()
  if (error) return error
  try { return successResponse(await reviewQueue(user!)) } catch (e) { return fail(e) }
}

const schema = z.union([
  z.object({ type: z.enum(['POST', 'REPLY']), id: z.string().max(40), approve: z.boolean(), note: z.string().max(300).nullable().optional() }),
  z.object({ report: z.string().max(40), hide: z.boolean(), note: z.string().max(300).nullable().optional() }),
  z.object({ type: z.literal('REPLY_REPORT'), id: z.string().max(40), reason: z.string().max(300).default('') }),
])

export async function POST(request: NextRequest) {
  const { error, user } = await signedIn()
  if (error) return error
  try {
    const v = schema.parse(await request.json()) as Record<string, unknown>
    if (typeof v.report === 'string') return successResponse(await handleReport(user!, v.report, !!v.hide, (v.note as string) ?? null))
    if (v.type === 'REPLY_REPORT') return successResponse(await report(user!, 'REPLY', v.id as string, (v.reason as string) ?? ''), 'Thank you — we will look at it · شكرًا — هنراجعها')
    return successResponse(await decide(user!, v.type as 'POST' | 'REPLY', v.id as string, !!v.approve, (v.note as string) ?? null))
  } catch (e) { return fail(e) }
}
