/** 6-4 CRM: GET = one file (timeline, tasks, forms) · POST = an action (activity, not now, lost, reopen, assign, task, edit). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { KINDS, LOST_REASONS, OUTCOMES, act, getContact } from '@/lib/crm/engine'
import { fail, staff } from '@/lib/crm/http'

type P = { params: Promise<{ id: string }> }

export async function GET(_req: NextRequest, { params }: P) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await getContact(user!, (await params).id)) } catch (e) { return fail(e) }
}

const note = z.string().trim().max(2000).nullish()
const actionSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('ACTIVITY'), channel: z.enum(['CALL', 'WHATSAPP', 'NOTE']), outcome: z.enum(OUTCOMES).nullish(), note }),
  z.object({ type: z.literal('NOT_NOW'), until: z.string().min(8), note }),
  z.object({ type: z.literal('LOST'), reason: z.enum(LOST_REASONS), note }),
  z.object({ type: z.literal('REOPEN') }),
  z.object({ type: z.literal('ASSIGN'), userId: z.string().nullable() }),
  z.object({ type: z.literal('TASK'), title: z.string().trim().min(2).max(200), dueAt: z.string().min(8), assignedToId: z.string().nullish() }),
  z.object({ type: z.literal('TASK_DONE'), taskId: z.string() }),
  z.object({ type: z.literal('EDIT'), name: z.string().trim().min(2).max(160).optional(), orgName: z.string().max(160).nullish(), email: z.string().max(160).nullish(), kind: z.enum(KINDS).optional(), campusId: z.string().nullish(), note }),
])

export async function POST(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await act(user!, (await params).id, actionSchema.parse(await req.json()) as never)) } catch (e) { return fail(e) }
}
