/** 2-د (S2783) the printed files of a partner's group: GET ?groupId= the sessions + their codes · GET ?groupId=&guides=1,2 the guides behind the covers · GET ?alerts=1 the wrong scans · POST new files / an emergency number · PATCH { code } «I saw it». */
import type { NextRequest } from 'next/server'
import type { Role } from '@prisma/client'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { requirePermission, requireSession } from '@/lib/academic/api-helpers'
import { getTeacherByUserId } from '@/lib/academic/teacher-scope'
import { requestPlaces } from '@/lib/places/server'
import { emergencyCode, GuideError, makeWeekFiles, seenScan, weekFiles, weekGuides, wrongScans } from '@/lib/guide-access/engine'
import { makeSchema } from '@/lib/guide-access/rules'

export const dynamic = 'force-dynamic'
const fail = (e: unknown) => { if (e instanceof GuideError) return errorResponse(e.code, e.message, e.status); console.error('[week-files]', e); return errors.internal() }
async function gate(resource: 'class_sections' | 'partners') {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const denied = requirePermission(session.user.role as Role, resource, 'update')
  if (denied) return { error: denied }
  // the codes are for the office only: an instructor never reads them, whatever else he may change
  if (await getTeacherByUserId(session.user.id)) return { error: errors.forbidden() }
  const user = { id: session.user.id, role: session.user.role as string }
  return { user, places: await requestPlaces(user) }
}
export async function GET(req: NextRequest) {
  const alerts = req.nextUrl.searchParams.get('alerts') === '1', groupId = req.nextUrl.searchParams.get('groupId')
  const g = await gate(alerts ? 'partners' : 'class_sections'); if (g.error) return g.error
  if (!alerts && !groupId) return errors.badRequest('groupId is required')
  const guides = req.nextUrl.searchParams.get('guides')
  try { return successResponse(guides !== null && !alerts ? await weekGuides(g.places, groupId!, guides.split(',').map(Number).filter((n) => n > 0).slice(0, 60)) : alerts ? await wrongScans(g.places) : await weekFiles(g.places, groupId!)) } catch (e) { return fail(e) }
}
export async function POST(req: NextRequest) {
  const g = await gate('class_sections'); if (g.error) return g.error
  const p = makeSchema.safeParse(await req.json().catch(() => null)); if (!p.success) return errors.validation(p.error)
  try { return successResponse('emergency' in p.data ? await emergencyCode(g.places, g.user, p.data as { groupId: string; emergency: number; note: string }) : await makeWeekFiles(g.places, g.user, p.data as { groupId: string; numbers: number[] })) } catch (e) { return fail(e) }
}
export async function PATCH(req: NextRequest) {
  const g = await gate('partners'); if (g.error) return g.error
  const b = (await req.json().catch(() => null)) as { code?: unknown } | null
  if (typeof b?.code !== 'string') return errors.badRequest('code is required')
  try { return successResponse(await seenScan(g.places, b.code)) } catch (e) { return fail(e) }
}
