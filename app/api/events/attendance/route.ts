/** Tick / untick one person on one day of an event. events:update */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { setAttendance } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

const body = z.object({ attendeeId: z.string().min(1).max(40), dayId: z.string().min(1).max(40), came: z.boolean() })

export async function POST(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await setAttendance(user!, v.data.attendeeId, v.data.dayId, v.data.came)) } catch (e) { return fail(e) }
}
