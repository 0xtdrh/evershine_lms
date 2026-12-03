/** 10-ب: the weights (0 = not counted) and limits. GET read · PUT update (owner 4/12: the numbers and the way of counting are settings). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { eduSettings, saveEduSettings } from '@/lib/education/engine'
import { eduUser } from '@/lib/education/http'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { error } = await eduUser('read')
  if (error) return error
  return successResponse(await eduSettings())
}

export async function PUT(request: NextRequest) {
  const { error, user } = await eduUser('update')
  if (error) return error
  try { await saveEduSettings(await request.json(), user!.id); return successResponse(await eduSettings(), 'Saved · اتحفظ') } catch (e) { console.error('[EDU_SETTINGS]', e); return errors.internal() }
}
