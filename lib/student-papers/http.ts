import { errorResponse, errors } from '@/lib/api-response'
import { PaperError } from './engine'

export function paperFail(e: unknown) {
  if (e instanceof PaperError) return errorResponse(e.code, e.message, e.status)
  console.error('[student-papers]', e)
  return errors.internal()
}
