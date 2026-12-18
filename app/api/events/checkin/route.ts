/** The door: scan / type a ticket → everybody on the booking is marked «came» today. events:update */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { checkIn } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

const body = z.object({ ticket: z.string().trim().min(4).max(300) })

export async function POST(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  const v = body.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.badRequest('Scan or type the ticket · امسح أو اكتب التذكرة')
  try { return successResponse(await checkIn(user!, v.data.ticket), 'Welcome') } catch (e) { return fail(e) }
}
