/** Hand the children over: only with the booking's pickup code. events:update */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { pickUp } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

const body = z.object({ code: z.string().trim().min(4).max(8) })

export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.badRequest('Type the pickup code · اكتب كود الاستلام')
  try { return successResponse(await pickUp(user!, (await params).id, v.data.code)) } catch (e) { return fail(e) }
}
