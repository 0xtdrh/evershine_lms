/** Shared bits of the course page routes (website:read / website:update). Server only. */
import { auth } from '@/lib/auth'
import { checkPermission, normalizeRole } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { CoursePageError, type Ref } from './course-page-store'

export type PageParams = { params: Promise<{ kind: string; id: string }> }

export async function pageUser(params: PageParams['params'], action: 'read' | 'update'): Promise<{ error: Response } | { userId: string; ref: Ref }> {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized() }
  const role = normalizeRole(session.user.role)
  if (!role || !checkPermission(role, 'website', action)) return { error: errors.forbidden() }
  const { kind, id } = await params
  if (kind !== 'TRACK' && kind !== 'COURSE') return { error: errors.badRequest('Unknown kind') }
  return { userId: session.user.id, ref: { kind, id } }
}

export function pageError(e: unknown) {
  if (e instanceof CoursePageError) return errorResponse(e.status === 404 ? 'NOT_FOUND' : 'BAD_REQUEST', e.message, e.status)
  throw e
}
