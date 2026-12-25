/** GET ?from&to (≤ 62 days) — event days for the groups calendar. events:read (an instructor: his own events). */
import { isRealDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { eventsInRange } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

const DAY = { test: isRealDay }

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  const from = req.nextUrl.searchParams.get('from') ?? ''
  const to = req.nextUrl.searchParams.get('to') ?? ''
  if (!DAY.test(from) || !DAY.test(to) || from > to || (Date.parse(to) - Date.parse(from)) / 86_400_000 > 62) return errors.badRequest('from / to: up to 62 days')
  try { return successResponse(await eventsInRange(user!, from, to)) } catch (e) { return fail(e) }
}
