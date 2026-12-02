/** S142 support routes: who is asking, the help-page permission and the error answers. */
import { NextResponse } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission, type Action } from '@/lib/rbac'
import { errorResponse, errors } from '@/lib/api-response'
import { HelpError } from './engine'

export async function signedIn() {
  const session = await auth()
  if (!session?.user) return { error: errors.unauthorized(), user: null }
  return { error: null, user: { id: session.user.id as string, role: session.user.role as string, name: session.user.name ?? null, campusId: (session.user as { campusId?: string | null }).campusId ?? null } }
}

export async function helpStaff(action: Action) {
  const r = await signedIn()
  if (r.error) return r
  if (!checkPermission(r.user!.role as never, 'help_center', action)) return { error: errors.forbidden(), user: null }
  return r
}

export const canManageHelp = (role: string) => checkPermission(role as never, 'help_center', 'update')

export function fail(e: unknown): NextResponse {
  if (e instanceof HelpError) return errorResponse(e.code, e.message, e.code === 'NOT_FOUND' ? 404 : 400)
  if (e && typeof e === 'object' && 'issues' in e) return errors.validation(e as never)
  console.error('[SUPPORT]', e)
  return errors.internal()
}
