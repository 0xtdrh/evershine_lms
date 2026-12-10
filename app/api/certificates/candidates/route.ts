/**
 * 9-ب batch 2 (10/12): «who gets what» for one group (S677) — every student, passed or not, certificate or not, waiting
 * for approval / payment. GET ?groupId= (certificates:read, places).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { canSeeGroup } from '@/lib/places/server'
import { groupCandidates } from '@/lib/certificates/policy-engine'
import { CertificateError } from '@/lib/certificates/engine'

export const dynamic = 'force-dynamic'

export async function GET(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'read')) return errors.forbidden()
  const groupId = (request.nextUrl.searchParams.get('groupId') ?? '').slice(0, 40)
  if (!groupId) return errors.badRequest('groupId is required')
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  if (!(await canSeeGroup(user, groupId))) return errors.notFound('Group')
  try {
    return successResponse(await groupCandidates(user, groupId))
  } catch (err) {
    if (err instanceof CertificateError) return errors.notFound('Group')
    console.error('[CERT_CANDIDATES]', err)
    return errors.internal()
  }
}
