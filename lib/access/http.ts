/** Shared bits of /api/access* (piece ج): Super Admin only, errors → responses. */
import { errorResponse, errors } from '@/lib/api-response'
import { TitleError } from '@/lib/job-titles/engine'
import { AccessError } from './engine'
export { superAdmin } from '@/lib/job-titles/http'

export function accessFail(e: unknown) {
  if (e instanceof AccessError || e instanceof TitleError) return errorResponse(e.code, e.message, e.status)
  console.error('[ACCESS]', e)
  return errors.internal()
}
