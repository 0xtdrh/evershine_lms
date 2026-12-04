/** Shared bits of the job-title routes: Super Admin only (owner 4/12), errors → responses. */
import { auth } from '@/lib/auth'
import { errorResponse, errors } from '@/lib/api-response'
import { TitleError } from './engine'

export async function superAdmin() {
  const s = await auth()
  if (!s?.user) return { err: errors.unauthorized(), user: null }
  if (s.user.role !== 'SUPER_ADMIN') return { err: errors.forbidden(), user: null }
  return { err: null, user: { id: s.user.id as string, role: 'SUPER_ADMIN' } }
}

export function titleFail(e: unknown) {
  if (e instanceof TitleError) return errorResponse(e.code, e.message, e.status)
  console.error('[JOB_TITLES]', e)
  return errors.internal()
}
