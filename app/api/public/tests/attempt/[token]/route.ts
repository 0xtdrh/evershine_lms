/**
 * 6-6: a try by its token — GET the result card (shareable, no answers, no mobile) · POST { questionId, optionId } one answer
 * of a placement test (only the question the engine asked) · PUT { answers } all answers of a track test.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { HOUR, rateLimit, requestIp } from '@/lib/rate-limit-db'
import { answerLevel, finishTrack, resultOf } from '@/lib/tests/engine'
import { fail } from '@/lib/tests/http'

type P = { params: Promise<{ token: string }> }

export async function GET(_req: NextRequest, { params }: P) {
  try { return successResponse(await resultOf((await params).token)) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`test-answer:ip:${requestIp(req)}`, 600, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try {
    const v = z.object({ questionId: z.string().min(1).max(20), optionId: z.string().min(1).max(20) }).parse(await req.json())
    return successResponse(await answerLevel((await params).token, v.questionId, v.optionId))
  } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest, { params }: P) {
  const limited = await rateLimit(`test-answer:ip:${requestIp(req)}`, 600, HOUR)
  if (!limited.ok) return errors.rateLimited(limited.resetAt)
  try {
    const v = z.object({ answers: z.record(z.string().max(20), z.string().max(20)) }).parse(await req.json())
    return successResponse(await finishTrack((await params).token, v.answers as Record<string, string>))
  } catch (e) { return fail(e) }
}
