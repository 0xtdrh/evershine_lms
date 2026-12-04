/** Batch B (owner 5/12, c02): GET ?q= — reception search (mobile / name / registration number / card) inside the person's places. */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { checkPermission } from '@/lib/rbac'
import { errors, successResponse } from '@/lib/api-response'
import { receptionSearch } from '@/lib/reception/engine'

export async function GET(req: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  if (!checkPermission(session.user.role as never, 'students', 'read') || ['TEACHER', 'STUDENT', 'PARENT', 'GUARDIAN'].includes(session.user.role as string)) return errors.forbidden()
  try {
    return successResponse(await receptionSearch(session.user, (req.nextUrl.searchParams.get('q') ?? '').slice(0, 120)))
  } catch (e) {
    console.error('[RECEPTION]', e)
    return errors.internal()
  }
}
