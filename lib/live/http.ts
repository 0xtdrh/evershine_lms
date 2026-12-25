/** Item 8-أ: shared answers for the live classroom APIs. */
import { ZodError } from 'zod'
import { errorResponse, errors } from '@/lib/api-response'
import { LiveError } from './engine'

const STATUS: Record<string, number> = { FORBIDDEN: 403, NOT_FOUND: 404, INVALID: 400, EMPTY: 409, ENDED: 409, TAKEN: 409, NOT_IN_GROUP: 403, WAITING: 409, BUSY: 503, LOCKED: 409, NO_PLAN: 409, MUST: 409, REASON: 409, SAFETY: 409, PIECE_FIRST: 409 }
export function liveFail(e: unknown) {
  if (e instanceof LiveError) return errorResponse(e.code, e.message, STATUS[e.code] ?? 400)
  // security probe 4/12: a wrong body is the sender's mistake, never a crash
  if (e instanceof ZodError || e instanceof SyntaxError) return errorResponse('INVALID', 'Wrong data · بيانات غلط', 400)
  console.error('[LIVE]', e)
  return errors.internal()
}
