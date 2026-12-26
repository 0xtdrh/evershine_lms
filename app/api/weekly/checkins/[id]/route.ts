/** S2734: PATCH { reply } — the manager answers one of his people. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { fail, worker } from '@/lib/work/http'
import { replyCheckin } from '@/lib/weekly/engine'

export const dynamic = 'force-dynamic'

export async function PATCH(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const { reply } = z.object({ reply: z.string().trim().min(2).max(600) }).parse(await request.json())
    return successResponse(await replyCheckin(user!, (await params).id, reply))
  } catch (e) { return fail(e) }
}
