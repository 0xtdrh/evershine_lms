/** S2773: POST { kind: BRANCH | INSTRUCTORS, campusId? } — «prepare the sheet now» (it also makes itself an hour before). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { successResponse } from '@/lib/api-response'
import { fail, worker } from '@/lib/work/http'
import { prepareNow } from '@/lib/weekly/engine'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const { error, user } = await worker()
  if (error) return error
  try {
    const v = z.object({ kind: z.enum(['BRANCH', 'INSTRUCTORS']), campusId: z.string().max(40).nullable().optional() }).parse(await request.json())
    return successResponse(await prepareNow(user!, v.kind, v.campusId ?? null))
  } catch (e) { return fail(e) }
}
