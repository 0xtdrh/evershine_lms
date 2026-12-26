/**
 * Owner 11/12 (item 18): instructor certificates. GET (certificates:read) → the list in the person's places ·
 * POST { teacherId, kind, scopeType?, scopeId?, title?, issuedOn?, note? } (certificates:create) → one certificate.
 */
import { realDay } from '@/lib/validation/day'
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse, createdResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { issueStaffByUser, listStaffCertificates } from '@/lib/certificates/staff-certs'
import { CertificateError } from '@/lib/certificates/engine'
import { STAFF_CERT_KINDS } from '@/lib/certificates/settings'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  if (!checkPermission(role, 'certificates', 'read')) return errors.forbidden()
  const user = { id: session!.user.id as string, role: session!.user.role as string }
  return successResponse({ rows: await listStaffCertificates(user), can: { create: checkPermission(role, 'certificates', 'create'), update: checkPermission(role, 'certificates', 'update') } })
}

const schema = z.object({
  teacherId: z.string().min(1).max(40),
  kind: z.enum(STAFF_CERT_KINDS),
  scopeType: z.enum(['TRACK', 'COURSE', 'LEVEL']).nullable().optional(),
  scopeId: z.string().max(40).nullable().optional(),
  title: z.string().max(200).nullable().optional(),
  issuedOn: realDay().nullable().optional(),
  note: z.string().max(300).nullable().optional(),
})

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'create')) return errors.forbidden()
  let body: unknown
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  const d = schema.safeParse(body)
  if (!d.success) return errors.validation(d.error)
  try {
    return createdResponse(await issueStaffByUser({ id: session!.user.id as string, role: session!.user.role as string }, d.data as Parameters<typeof issueStaffByUser>[1]))
  } catch (e) {
    if (e instanceof CertificateError) return e.status === 404 ? errors.notFound('Certificate') : errors.badRequest(`${e.en} · ${e.ar}`)
    console.error('[STAFF_CERT_ISSUE]', e)
    return errors.internal()
  }
}
