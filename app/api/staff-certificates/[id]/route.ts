/** Owner 11/12: POST { action: 'revoke', reason } (certificates:update, places-checked) — the instructor certificate ends now. */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { revokeStaffCertificate } from '@/lib/certificates/staff-certs'
import { CertificateError } from '@/lib/certificates/engine'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'update')) return errors.forbidden()
  const { id } = await params
  let body: { action?: string; reason?: string }
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  if (body?.action !== 'revoke') return errors.badRequest('Unknown action')
  try {
    await revokeStaffCertificate({ id: session!.user.id as string, role: session!.user.role as string }, id.slice(0, 40), String(body.reason ?? ''))
    return successResponse({ ok: true })
  } catch (e) {
    if (e instanceof CertificateError) return e.status === 404 ? errors.notFound('Certificate') : errors.badRequest(`${e.en} · ${e.ar}`)
    console.error('[STAFF_CERT_REVOKE]', e)
    return errors.internal()
  }
}
