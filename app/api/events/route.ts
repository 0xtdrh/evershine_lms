/**
 * Events (owner 18/12):
 *   GET  ?when=upcoming|past|all&status=  — the events of my places (an instructor: the ones he is on the team of)
 *   POST — a new event (draft). events:create
 */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createEvent, listEvents } from '@/lib/events/engine'
import { fail, staff } from '@/lib/events/http'

export async function GET(req: NextRequest) {
  const { error, user } = await staff('read')
  if (error) return error
  const sp = req.nextUrl.searchParams
  const when = sp.get('when')
  try {
    return successResponse(await listEvents(user!, { when: when === 'past' || when === 'all' ? when : 'upcoming', status: sp.get('status') }))
  } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('create')
  if (error) return error
  try { return createdResponse(await createEvent(user!, await req.json().catch(() => null)), 'Event saved') } catch (e) { return fail(e) }
}
