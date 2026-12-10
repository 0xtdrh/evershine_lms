/**
 * 9-ب batch 2 (10/12): bulk actions (S699).
 * POST { action: 'approve', ids }            → certificates:approve
 *      { action: 'reveal' | 'hide', ids }    → certificates:update
 *      { action: 'issue', groupId, studentIds? } → certificates:create (everyone READY in the group, or the chosen ones)
 *      { action: 'print', ids }              → certificates:read (written in each certificate's history)
 *      { action: 'event', name, date, type, studentIds } → certificates:create (batch 5: workshop / competition / event, one each)
 * Places are checked for every certificate / student.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { canSeeGroup } from '@/lib/places/server'
import { CertificateError } from '@/lib/certificates/engine'
import { approveCertificates, bulkReveal, issueForEvent, issueForGroup, logPrints } from '@/lib/certificates/policy-engine'

export const dynamic = 'force-dynamic'

const schema = z.object({
  action: z.enum(['approve', 'reveal', 'hide', 'issue', 'print', 'event']),
  name: z.string().max(120).optional(),
  date: z.string().max(10).optional(),
  /** owner 11/12: an event's certificates wait for the ceremony day (empty = shown at once) */
  ceremonyDate: z.string().max(10).nullable().optional(),
  type: z.enum(['ACHIEVEMENT', 'COMPLETION', 'PERFORMANCE']).optional(),
  ids: z.array(z.string().max(40)).max(500).optional(),
  groupId: z.string().max(40).optional(),
  studentIds: z.array(z.string().max(40)).max(500).optional(),
})

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  let body: unknown
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  const parsed = schema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const d = parsed.data
  const need = d.action === 'approve' ? 'approve' : d.action === 'issue' || d.action === 'event' ? 'create' : d.action === 'print' ? 'read' : 'update'
  if (!checkPermission(role, 'certificates', need)) return errors.forbidden()
  try {
    if (d.action === 'event') {
      if (!d.studentIds?.length) return errors.badRequest('studentIds are required')
      return successResponse(await issueForEvent(user, { name: d.name ?? '', date: d.date ?? '', type: d.type ?? 'ACHIEVEMENT', studentIds: d.studentIds, ceremonyDate: d.ceremonyDate ?? null }))
    }
    if (d.action === 'issue') {
      if (!d.groupId) return errors.badRequest('groupId is required')
      if (!(await canSeeGroup(user, d.groupId))) return errors.notFound('Group')
      return successResponse(await issueForGroup(user, d.groupId, d.studentIds))
    }
    if (!d.ids?.length) return errors.badRequest('ids are required')
    if (d.action === 'approve') return successResponse({ done: await approveCertificates(user, d.ids) })
    if (d.action === 'print') return successResponse({ done: await logPrints(user, d.ids) })
    return successResponse({ done: await bulkReveal(user, d.ids, d.action === 'reveal') })
  } catch (err) {
    if (err instanceof CertificateError) return errors.badRequest(`${err.en} | ${err.ar}`)
    console.error('[CERT_BULK]', err)
    return errors.internal()
  }
}
