/** 6-5: GET — families who stopped 30–365 days ago (crm:read) · POST { guardianId } — bring them back to follow-up (crm:update). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { startWinBack, winBackList } from '@/lib/crm/bodies-engine'
import { fail, staff } from '@/lib/crm/http'

export async function GET() {
  const { error, user } = await staff('read')
  if (error) return error
  try { return successResponse(await winBackList(user!)) } catch (e) { return fail(e) }
}

export async function POST(req: NextRequest) {
  const { error, user } = await staff('update')
  if (error) return error
  try { return successResponse(await startWinBack(user!, z.object({ guardianId: z.string().min(5).max(40) }).parse(await req.json()).guardianId)) } catch (e) { return fail(e) }
}
