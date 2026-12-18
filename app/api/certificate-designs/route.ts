/**
 * 9-ب batch 3 (10/12): certificate designs (S665 a design per type + scope, S666 front + back, S667 signatures, language).
 * GET (certificates:read) → every design + the lists to pick a scope · POST (certificates:approve) → a new design.
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, createdResponse, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { listDesigns, saveDesign } from '@/lib/certificates/templates'
import { CertificateError } from '@/lib/certificates/engine'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  if (!checkPermission(role, 'certificates', 'read')) return errors.forbidden()
  const [designs, campuses, tracks, courses, levels, partnerPlaces] = await Promise.all([
    listDesigns(),
    prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.track.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.academicSubject.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.level.findMany({ select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] }),
    prisma.campus.count({ where: { isActive: true, partnerId: { not: null } } }), // S1338
  ])
  return successResponse({
    designs, canEdit: checkPermission(role, 'certificates', 'approve'), hasPartners: partnerPlaces > 0,
    scopes: { CAMPUS: campuses, TRACK: tracks, COURSE: courses, LEVEL: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}` })) },
  })
}

export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'approve')) return errors.forbidden()
  let body: { name?: string; isDefault?: boolean; design?: Record<string, unknown> }
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  try {
    return createdResponse(await saveDesign(session!.user.id as string, { name: body.name ?? '', isDefault: !!body.isDefault, design: body.design ?? {} }))
  } catch (err) {
    if (err instanceof CertificateError) return errors.badRequest(`${err.en} | ${err.ar}`)
    console.error('[CERT_DESIGN]', err)
    return errors.internal()
  }
}
