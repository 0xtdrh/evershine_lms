/** Item 10 S81: one lesson video — watched per minute and where the ones who did not finish stopped. ?levelId&blockId&campusId&days */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { videoExits } from '@/lib/followup/exits-engine'
import { followUpUser } from '@/lib/followup/http'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { error, user } = await followUpUser('exits')
  if (error) return error
  const sp = request.nextUrl.searchParams
  if (!sp.get('levelId') || !sp.get('blockId')) return errors.badRequest('levelId and blockId')
  try { return successResponse(await videoExits(user!, { levelId: sp.get('levelId')!, blockId: sp.get('blockId')!, campusId: sp.get('campusId'), days: Number(sp.get('days')) || 90 })) } catch (e) { console.error('[EXITS_VIDEO]', e); return errors.internal() }
}
