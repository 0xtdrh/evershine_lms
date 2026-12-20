/** One event: GET = the event + bookings + attendance (events:read); PUT = edit (events:update). */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { eventDetail, updateEvent } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

type P = { params: Promise<{ id: string }> }

export async function GET(_: NextRequest, { params }: P) {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await eventDetail(user!, (await params).id)) } catch (e) { return fail(e) }
}

export async function PUT(req: NextRequest, { params }: P) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await updateEvent(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
