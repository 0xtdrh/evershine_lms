/** 3-أ: the team's device (the secret of its join, no sign-in). GET ?t= · POST { t, move, reason } or { t, kind, text | photo (base64) }. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, successResponse } from '@/lib/api-response'
import { addEvidence, deviceAct, teamForDevice } from '@/lib/lesson-plan/teams'
import { EVIDENCE_KINDS } from '@/lib/lesson-plan/team-rules'
import { liveFail } from '@/lib/live/http'
import { rateLimit } from '@/lib/rate-limit-db'

export const dynamic = 'force-dynamic'
const t = z.string().min(10).max(64)
const schema = z.union([
  z.object({ t, move: z.enum(['PIECE', 'ASK', 'STUCK', 'UNSTUCK', 'HARDER']), reason: z.string().max(200).optional() }),
  z.object({ t, kind: z.enum(EVIDENCE_KINDS), text: z.string().max(20_000).optional(), photo: z.string().max(1_000_000).optional() }),
])

export async function GET(request: NextRequest) {
  try { return successResponse(await teamForDevice(String(request.nextUrl.searchParams.get('t') ?? '').slice(0, 64))) } catch (e) { return liveFail(e) }
}
export async function POST(request: NextRequest) {
  try {
    const v = schema.parse(await request.json())
    const rl = await rateLimit(`live-team:${v.t}`, 40, 60_000)
    if (!rl.ok) return errorResponse('RATE_LIMITED', 'Slow down a little · استنى شوية', 429)
    if ('move' in v) return successResponse(await deviceAct(v.t, v.move, v.reason))
    const f = v as { t: string; kind: string; text?: string; photo?: string }
    return successResponse(await addEvidence(f.t, { kind: f.kind, text: f.text, photo: f.photo ? new Uint8Array(Buffer.from(f.photo, 'base64')) : null }))
  } catch (e) { return liveFail(e) }
}
