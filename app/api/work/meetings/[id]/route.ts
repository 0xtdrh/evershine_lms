/** S163: one meeting — notes, who came, its decisions (tasks) and the decisions of the meeting before it (+ S2773 its sheet).
 *  POST { attendeeIds?, notes?, decisions: [{ title, assigneeId, dueDate }] } — closes a prepared one; each decision = a task with a name and a day. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { getMeeting } from '@/lib/work/b3b-engine'
import { fail, worker } from '@/lib/work/http'
import { z } from 'zod'
import { closeMeeting } from '@/lib/weekly/engine'
import { realDay } from '@/lib/validation/day'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await getMeeting(user!, (await params).id)) } catch (e) { return fail(e) }
}


const closeSchema = z.object({
  attendeeIds: z.array(z.string().max(40)).max(50).optional(), notes: z.string().max(10000).nullable().optional(),
  decisions: z.array(z.object({ title: z.string().trim().min(2).max(200), assigneeId: z.string().min(1).max(40), dueDate: realDay() })).max(30).default([]),
})
export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await closeMeeting(user!, (await params).id, closeSchema.parse(await request.json()) as never)) } catch (e) { return fail(e) }
}
