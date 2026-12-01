/** 6-1 forms: handle one answer — status / note / person / tags (forms:update; accepting or refusing an answer needs
 *  forms:approve). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { updateResponse } from '@/lib/forms/engine'
import { fail, staff } from '@/lib/forms/http'

const body = z.object({
  status: z.enum(['NEW', 'REVIEWED', 'PENDING', 'ACCEPTED', 'REJECTED']).optional(),
  note: z.string().trim().max(2000).nullable().optional(),
  assignedToId: z.string().max(40).nullable().optional(),
  tags: z.array(z.string().trim().max(40)).max(10).optional(),
})

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string; rid: string }> }) {
  const parsed = body.safeParse(await req.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  const deciding = parsed.data.status === 'ACCEPTED' || parsed.data.status === 'REJECTED'
  const { error, user } = await staff(deciding ? 'approve' : 'update')
  if (error) return error
  try {
    const { id, rid } = await params
    return successResponse(await updateResponse(user!, id, rid, parsed.data), 'Saved')
  } catch (e) { return fail(e) }
}
