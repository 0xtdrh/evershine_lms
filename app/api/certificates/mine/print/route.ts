/**
 * Owner 11/12: POST { ids } — a parent / student prints their own certificate from the portal. Counted per certificate
 * (certificates settings parentPrintMax); refused when the rule is closed or no print is left (ask the branch).
 */
import { NextRequest } from 'next/server'
import { auth } from '@/lib/auth'
import { errors, successResponse } from '@/lib/api-response'
import { recordFamilyPrint } from '@/lib/certificates/family-print'
import { CertificateError } from '@/lib/certificates/engine'

export const dynamic = 'force-dynamic'

export async function POST(request: NextRequest) {
  const session = await auth()
  if (!session?.user) return errors.unauthorized()
  let body: { ids?: unknown }
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === 'string').map((x) => x.slice(0, 40)).slice(0, 50) : []
  if (!ids.length) return errors.validation({ errors: [{ path: ['ids'], message: 'ids is required' }] } as never)
  try {
    return successResponse({ printed: await recordFamilyPrint({ id: session.user.id as string, role: session.user.role as string }, ids) })
  } catch (e) {
    if (e instanceof CertificateError) return errors.forbidden(`${e.en} · ${e.ar}`)
    console.error('[CERT_FAMILY_PRINT]', e)
    return errors.internal()
  }
}
