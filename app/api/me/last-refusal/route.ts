/**
 * GET /api/me/last-refusal — why the save that just failed was refused (final test 14/12). About half of the save routes have no
 * answer of their own when the database refuses (a text too long, a closed month, two people at once): the browser got an empty 500.
 * lib/api-client.ts asks here only after such an empty answer. It is the person's own last refusal, kept 10 seconds, told once.
 */

import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { BUSY_MESSAGE, takeRecentBusy, takeRecentRefusal, takeRecentTooLong, TOO_LONG_MESSAGE } from '@/lib/month-close/refusal'

export const dynamic = 'force-dynamic'

export async function GET() {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  const locked = takeRecentRefusal()
  if (locked) return successResponse({ code: 'MONTH_LOCKED', message: locked.message })
  if (takeRecentBusy()) return successResponse({ code: 'BUSY', message: BUSY_MESSAGE })
  if (takeRecentTooLong()) return successResponse({ code: 'TOO_LONG', message: TOO_LONG_MESSAGE })
  return successResponse({ code: null, message: null })
}
