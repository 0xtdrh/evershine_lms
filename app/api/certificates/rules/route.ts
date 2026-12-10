/**
 * 9-ب batch 2 (10/12): when certificates come out / are shown, per company / branch / track / course / level (S694, S691).
 * GET (certificates:read) → rules + the lists to pick a scope · PUT { rules } (certificates:approve).
 */
import { NextRequest } from 'next/server'
import { requireSession } from '@/lib/academic/api-helpers'
import { errors, successResponse } from '@/lib/api-response'
import { checkPermission } from '@/lib/rbac'
import { prisma } from '@/lib/prisma'
import { getRules, saveRules } from '@/lib/certificates/policy-engine'
import { DEFAULT_POLICY } from '@/lib/certificates/policy'
import { getCertSettings, saveCertSettings } from '@/lib/certificates/settings'

export const dynamic = 'force-dynamic'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const role = session!.user.role as never
  if (!checkPermission(role, 'certificates', 'read')) return errors.forbidden()
  const [rules, settings, campuses, tracks, courses, levels] = await Promise.all([
    getRules(),
    getCertSettings(),
    prisma.campus.findMany({ where: { isActive: true }, select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.track.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.academicSubject.findMany({ select: { id: true, name: true }, orderBy: { name: 'asc' } }),
    prisma.level.findMany({ select: { id: true, name: true, subject: { select: { name: true } } }, orderBy: [{ subjectId: 'asc' }, { order: 'asc' }] }),
  ])
  return successResponse({
    rules, settings, defaults: DEFAULT_POLICY, canEdit: checkPermission(role, 'certificates', 'approve'),
    scopes: {
      CAMPUS: campuses, TRACK: tracks, COURSE: courses,
      LEVEL: levels.map((l) => ({ id: l.id, name: `${l.subject?.name ?? ''} — ${l.name}` })),
    },
  })
}

export async function PUT(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error) return error
  if (!checkPermission(session!.user.role as never, 'certificates', 'approve')) return errors.forbidden()
  let body: { rules?: unknown; settings?: unknown }
  try { body = await request.json() } catch { return errors.validation({ errors: [{ path: ['body'], message: 'Invalid JSON' }] } as never) }
  const uid = session!.user.id as string
  // owner 11/12: the small settings (family print limit, reminders, instructor certificate validity) save with the rules
  const settings = body?.settings !== undefined ? await saveCertSettings(body.settings, uid) : await getCertSettings()
  return successResponse({ rules: body?.rules !== undefined ? await saveRules(body.rules, uid) : await getRules(), settings })
}
