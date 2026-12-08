/**
 * S163 meetings. GET — the meetings this person sees (managers: all; others: the ones they attended).
 * POST { title, date, attendeeIds?, notes?, previousId?, decisions?: [{ title, assigneeId?, dueDate? }] } — each decision = a task.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createMeeting, listMeetings } from '@/lib/work/b3b-engine'
import { fail, worker } from '@/lib/work/http'
import { realDay } from '@/lib/validation/day'

export const dynamic = 'force-dynamic'
const ymd = realDay()

export async function GET() {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await listMeetings(user!)) } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({
      title: z.string().trim().min(2).max(200), date: ymd, attendeeIds: z.array(z.string().max(40)).max(50).optional(), notes: z.string().max(10000).nullable().optional(),
      previousId: z.string().max(40).nullable().optional(), decisions: z.array(z.object({ title: z.string().trim().max(200), assigneeId: z.string().max(40).nullable().optional(), dueDate: ymd.nullable().optional() })).max(30).optional(),
    }).parse(await request.json())
    return createdResponse(await createMeeting(user!, v as never), 'Saved · اتحفظ')
  } catch (e) { return fail(e) }
}
