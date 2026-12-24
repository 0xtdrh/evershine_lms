/** M1 partners — turns an engine outcome into an API response. */

import { errorResponse, successResponse } from '@/lib/api-response'

export function outcome<T>(r: { ok: true; value: T } | { ok: false; code: string; message: string }, message?: string) {
  if (r.ok) return successResponse((r as { value: T }).value, message)
  const e = r as { code: string; message: string }
  return errorResponse(e.code, e.message, e.code === 'NOT_FOUND' ? 404 : e.code === 'CONFLICT' ? 409 : 400)
}

/** Like `outcome`, but «not allowed» answers 403 (new routes; the old ones keep their 400). */
export function outcomeStrict<T>(r: { ok: true; value: T } | { ok: false; code: string; message: string }, message?: string) {
  if (!r.ok && (r as { code: string }).code === 'FORBIDDEN') return errorResponse('FORBIDDEN', (r as { message: string }).message, 403)
  return outcome(r, message)
}
