/**
 * S2773: POST { kind: BRANCH | INSTRUCTORS, campusId? } — «prepare the sheet now» (it also makes itself an hour before).
 * S2791: with { date, time } — «the next meeting is on …» (moves the coming one). DELETE ?id= — the coming one is cancelled.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { isRealDay } from '@/lib/validation/day'
import { fail, worker } from '@/lib/work/http'
import { cancelPlanned, planMeeting, prepareNow } from '@/lib/weekly/engine'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ kind: z.enum(['BRANCH', 'INSTRUCTORS']), campusId: z.string().max(40).nullable().optional(), date: z.string().refine(isRealDay, 'Choose a day · اختار يوم').optional(), time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose the hour · اختار الساعة').optional() }).refine((x) => !x.date === !x.time, 'A day and an hour · يوم وساعة').parse(await request.json())
    if (v.date && v.time) return successResponse(await planMeeting(user!, v.kind, v.campusId ?? null, v.date, v.time))
    return successResponse(await prepareNow(user!, v.kind, v.campusId ?? null))
  } catch (e) { return fail(e) }
}

export async function DELETE(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await cancelPlanned(user!, request.nextUrl.searchParams.get('id') ?? '')) } catch (e) { return fail(e) }
}
