/** Item 10 S82: the days of the steps (student / parent / secretary task / branch manager) + on/off. GET read · PUT update. */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { followUpSettings, saveFollowUpSettings } from '@/lib/followup/engine'
import { followUpUser } from '@/lib/followup/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error } = await followUpUser('read')
  if (error) return error
  return successResponse(await followUpSettings())
}

export async function PUT(request: NextRequest) {
  const { error, user } = await followUpUser('update')
  if (error) return error
  try { await saveFollowUpSettings(await request.json(), user!.id); return successResponse(await followUpSettings(), 'Saved · اتحفظ') } catch (e) { console.error('[FOLLOWUP_SETTINGS]', e); return errors.internal() }
}
