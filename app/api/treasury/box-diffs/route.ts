/** S2616 / S2617: GET = old expenses / salaries changed after a count, a closed month or a bank match; POST { id, how, note? } = decide. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { errors, successResponse } from '@/lib/api-response'
import { treasuryError, treasuryUser } from '@/lib/treasury/http'
import { boxDiffs, decideBoxDiff, DECISIONS } from '@/lib/treasury/paid-from-decide'
import { syncMovements } from '@/lib/treasury/sync'
import { withMonthLock } from '@/lib/month-close/with-lock'

const schema = z.object({ id: z.string().min(5).max(40), how: z.enum(DECISIONS), note: z.string().trim().max(300).nullish() })

export async function GET() {
  const u = await treasuryUser('read')
  if ('error' in u) return u.error
  await syncMovements(true)
  return successResponse(await boxDiffs(u.user))
}

async function POST_(request: NextRequest) {
  const u = await treasuryUser('approve')
  if ('error' in u) return u.error
  const parsed = schema.safeParse(await request.json().catch(() => null))
  if (!parsed.success) return errors.validation(parsed.error)
  try { return successResponse(await decideBoxDiff(u.user, parsed.data.id, parsed.data.how, parsed.data.note), 'Saved · اتحفظ') } catch (e) { return treasuryError(e) }
}
export const POST = withMonthLock(POST_)
