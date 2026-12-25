/** S2402: photos of the sessions at the partner's places — checked, every child in them agreed, no names. */
import type { NextRequest } from 'next/server'
import { successResponse } from '@/lib/api-response'
import { ask } from '@/lib/partner-portal/http'
import { portalLog } from '@/lib/partner-portal/server'
import { partnerAlbum } from '@/lib/albums/engine'

export async function GET(request: NextRequest) {
  const { ctx, error } = await ask(request)
  if (error) return error
  if (!ctx.demo) await portalLog(ctx, 'ALBUM')
  return successResponse(await partnerAlbum(ctx))
}
