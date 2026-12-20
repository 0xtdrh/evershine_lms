/** S1287: GET ?status=&campusId= — trial lessons (places-limited; an instructor sees own) · POST — book one (trial_lessons:create). */
import { NextRequest } from 'next/server'
import { createdResponse, successResponse } from '@/lib/api-response'
import { createTrial, listTrials } from '@/lib/trials/engine'
import { fail, who } from '@/lib/trials/http'

export async function GET(req: NextRequest) {
  const { error, user } = await who('read')
  if (error) return error
  const sp = req.nextUrl.searchParams
  try { return successResponse(await listTrials(user!, { status: sp.get('status'), campusId: sp.get('campusId') })) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await who('create')
  if (error) return error
  try { return createdResponse(await createTrial(user!, await req.json())) } catch (e) { return fail(e) }
}
