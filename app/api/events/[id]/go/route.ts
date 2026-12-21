/** «Continue in a group» of one event (owner 21/12). GET the tab · PUT the event's own choices · POST { action: COACH, attendeeId, levelId?, note? } | { action: SEND } (events:update) */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { EventsError } from '@/lib/events/engine'
import { goPanel, saveEventGo, sendNow, setCoach } from '@/lib/events/go'

type Ctx = { params: Promise<{ id: string }> }
export async function GET(_: NextRequest, { params }: Ctx) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await goPanel(user!, (await params).id)) } catch (e) { return fail(e) }
}
export async function PUT(req: NextRequest, { params }: Ctx) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await saveEventGo(user!, (await params).id, await req.json().catch(() => null)), 'Saved') } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest, { params }: Ctx) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const id = (await params).id
    const b = ((await req.json().catch(() => null)) ?? {}) as { action?: string; attendeeId?: string; levelId?: string | null; note?: string | null }
    if (b.action === 'COACH' && b.attendeeId) return successResponse(await setCoach(user!, id, b.attendeeId, { levelId: b.levelId, note: b.note }))
    if (b.action === 'SEND') return successResponse(await sendNow(user!, id))
    throw new EventsError('INVALID', 'Unknown action · إجراء مش معروف')
  } catch (e) { return fail(e) }
}
