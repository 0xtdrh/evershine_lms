/**
 * 9-ب batch 1 (10/12): one certificate for the team.
 * GET  → details + history (certificates:read, places).
 * POST { action: 'revoke' | 'reissue' | 'copy' | 'print', reason? } → certificates:update (print = read).
 *   revoke  = REVOKED with a reason (the reason is never public),
 *   reissue = a new «<number>-R<n>» replaces it (name corrected, damaged paper),
 *   copy    = a lost paper printed again («copy N»),
 *   print   = written in the history.
 */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { certificateDetail } from '@/lib/certificates/staff'
import { CertificateError, logCertEvent, markCopy, reissueCertificate, revokeCertificate } from '@/lib/certificates/engine'

export const dynamic = 'force-dynamic'

export async function GET(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  if (!checkPermission(role, 'certificates', 'read')) return errors.forbidden()
  const { id } = await params
  const data = await certificateDetail({ id: session!.user.id as string, role: session!.user.role as string }, id)
  if (!data) return errors.notFound('Certificate')
  return successResponse({ ...data, can: { update: checkPermission(role, 'certificates', 'update') } })
}

const actionSchema = z.object({
  action: z.enum(['revoke', 'reissue', 'copy', 'print']),
  reason: z.string().max(300).optional(),
})

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  let body: unknown
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  const parsed = actionSchema.safeParse(body)
  if (!parsed.success) return errors.validation(parsed.error)
  const { action, reason } = parsed.data
  if (!checkPermission(role, 'certificates', action === 'print' ? 'read' : 'update')) return errors.forbidden()
  const { id } = await params
  // places: the same check as the details (someone else's branch = not found)
  if (!(await certificateDetail(user, id))) return errors.notFound('Certificate')
  try {
    if (action === 'revoke') { await revokeCertificate(id, user.id, reason ?? ''); return successResponse({ ok: true }) }
    if (action === 'reissue') return successResponse(await reissueCertificate(id, user.id, reason ?? ''))
    if (action === 'copy') return successResponse({ copies: await markCopy(id, user.id) })
    await logCertEvent(id, 'PRINT', user.id, reason ?? null)
    return successResponse({ ok: true })
  } catch (err) {
    if (err instanceof CertificateError) return errors.badRequest(`${err.en} · ${err.ar}`)
    console.error('[CERTIFICATE_ACTION]', err)
    return errors.internal()
  }
}
