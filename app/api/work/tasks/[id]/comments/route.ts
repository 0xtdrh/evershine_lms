/** S166: a task's comments (+ @mentions) and its log. GET the thread · POST { body, mentions?: userIds }. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { createdResponse, successResponse } from '@/lib/api-response'
import { addComment, taskThread } from '@/lib/work/extras-engine'
import { fail, worker } from '@/lib/work/http'

export const dynamic = 'force-dynamic'

export async function GET(_request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try { return successResponse(await taskThread(user!, (await params).id)) } catch (e) { return fail(e) }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ body: z.string().trim().min(1).max(3000), mentions: z.array(z.string().max(40)).max(10).optional() }).parse(await request.json())
    return createdResponse(await addComment(user!, (await params).id, v.body!, v.mentions ?? []))
  } catch (e) { return fail(e) }
}
