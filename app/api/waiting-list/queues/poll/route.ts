/**
 * «جاهزين تبدأوا؟» — the desk's side (waiting_list:update, own places).
 * GET ?key=  the best times for a new group of this queue
 * POST  { key, options: slots[][], hours }  ask every family of the queue
 * PATCH { pollId, studentId, picks }  the answer of a family that told us by phone · { pollId, close: true }
 */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { WaitingError } from '@/lib/waiting/offers'
import { answerPoll, askReady, closePoll, suggestTimes } from '@/lib/waiting/polls'
import { askSchema, pollPatchSchema, type AskInput, type PollAnswerInput } from '@/lib/waiting/times-rules'

export const dynamic = 'force-dynamic'

async function desk(run: (user: { id: string; role: string }) => Promise<Response>) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const denied = requirePermission(session.user.role as Role, 'waiting_list', 'update')
  if (denied) return denied
  try {
    return await run(session.user)
  } catch (e) {
    if (e instanceof WaitingError) return errorResponse(e.code, e.message, e.status)
    console.error('[WAITING_POLL]', e)
    return errors.internal()
  }
}

export const GET = (req: NextRequest) => desk(async (user) => successResponse(await suggestTimes(user, req.nextUrl.searchParams.get('key') ?? '')))

export const POST = (req: NextRequest) => desk(async (user) => {
  const parsed = askSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  return successResponse(await askReady(user, parsed.data as AskInput))
})

export const PATCH = (req: NextRequest) => desk(async (user) => {
  const parsed = pollPatchSchema.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const v = parsed.data as PollAnswerInput & { close?: true }
  return successResponse(v.close ? await closePoll(user, v.pollId) : await answerPoll({ pollId: v.pollId, studentId: v.studentId, picks: v.picks, userId: user.id, students: null }, user))
})
