/** Volunteers (S1198) and incidents (S1286) of an event: GET both (?q= finds a student to ask); POST { do, … } answers the new list. */
import { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { fail, staff } from '@/lib/events/http'
import { errors } from '@/lib/api-response'
import { addIncident, askVolunteer, closeIncident, incidents, setVolunteer, volunteerSearch, volunteers } from '@/lib/events/crew'

export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  try {
    const q = req.nextUrl.searchParams.get('q')
    if (q !== null) return successResponse(await volunteerSearch(user!, q))
    const { id } = await params
    return successResponse({ volunteers: await volunteers(user!, id), incidents: await incidents(user!, id) })
  } catch (e) { return fail(e) }
}

const DO = { ask: askVolunteer, set: setVolunteer, incident: addIncident, closeIncident } as const
export async function POST(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { error, user } = await staff('update')
  if (error) return error
  const body = (await req.json().catch(() => null)) as { do?: string } | null
  const run = DO[body?.do as keyof typeof DO]
  if (!body || !run) return errors.badRequest('Unknown action · حركة مش معروفة')
  try { return successResponse(await run(user!, (await params).id, body), 'Saved') } catch (e) { return fail(e) }
}
