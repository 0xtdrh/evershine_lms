/** Item 10 S82: run the daily follow-up sweep now (learning_followup:update) — the steps are sent once each. */
import { errors, successResponse } from '@/lib/api-response'
import { followUpSweep } from '@/lib/followup/engine'
import { followUpUser } from '@/lib/followup/http'

export const dynamic = 'force-dynamic'

export async function POST() {
  const { error } = await followUpUser('update')
  if (error) return error
  try { return successResponse(await followUpSweep()) } catch (e) { console.error('[FOLLOWUP_RUN]', e); return errors.internal() }
}
