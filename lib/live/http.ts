/** Item 8-أ: shared answers for the live classroom APIs. */
import { errorResponse, errors } from '@/lib/api-response'
import { LiveError } from './engine'

const STATUS: Record<string, number> = { FORBIDDEN: 403, NOT_FOUND: 404, INVALID: 400, EMPTY: 409, ENDED: 409, TAKEN: 409, NOT_IN_GROUP: 403, WAITING: 409, BUSY: 503 }
export function liveFail(e: unknown) {
  if (e instanceof LiveError) return errorResponse(e.code, e.message, STATUS[e.code] ?? 400)
  console.error('[LIVE]', e)
  return errors.internal()
}
