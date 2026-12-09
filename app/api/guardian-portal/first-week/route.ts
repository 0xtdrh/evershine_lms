/** Owner 5/12: GET — the family's open «how was the first session?» questions (first week) · POST — the answer (once per child). */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { familySession } from '@/lib/accounts/portal'
import { answerFirstWeek, familyFirstWeek, FirstWeekError } from '@/lib/first-week/engine'
import { FIRST_WEEK_ANSWERS } from '@/lib/first-week/rules'

function fail(e: unknown) {
  if (e instanceof FirstWeekError) return errorResponse(e.code, e.message, e.status)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[FIRST_WEEK]', e)
  return errors.internal()
}

export async function GET() {
  const f = await familySession()
  if (f.error) return f.error
  try { return successResponse(await familyFirstWeek(f.guardian.id)) } catch (e) { return fail(e) }
}

const schema = z.object({ studentId: z.string().min(5).max(40), answer: z.enum(FIRST_WEEK_ANSWERS), note: z.string().trim().max(300).nullish() })

export async function POST(req: NextRequest) {
  const f = await familySession()
  if (f.error) return f.error
  try {
    const v = schema.parse(await req.json())
    const { parentMay } = await import('@/lib/family/access')
    if (!(await parentMay(f.session.user.id, v.studentId, 'REQUESTS'))) return errors.forbidden()
    return successResponse(await answerFirstWeek(f.guardian.id, v as never))
  } catch (e) { return fail(e) }
}
