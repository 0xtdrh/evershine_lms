/**
 * GET  /api/family-packages (?group=<id> = what this group offers, ?student=<id> = the child's packages, ?scopes=1 = the «for whom» lists)
 * POST /api/family-packages — a new package (a draft)
 */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { failure, gate } from '@/lib/family-packages/http'
import { createPackage, listPackages, packageOffers, scopeChoices, studentPackages } from '@/lib/family-packages/engine'
import { packageSchema } from '@/lib/family-packages/rules'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const sp = req.nextUrl.searchParams, group = sp.get('group'), student = sp.get('student')
  const g = await gate('read', { ...(group && { groupId: group }), ...(student && { studentId: student }) })
  if (g.error) return g.error
  try {
    if (group) return successResponse(await packageOffers(group))
    if (student) return successResponse(await studentPackages(student))
    if (sp.get('scopes')) return successResponse(await scopeChoices(g.user))
    return successResponse(await listPackages(g.user))
  } catch (e) { return failure(e) }
}

export async function POST(req: NextRequest) {
  const g = await gate('create')
  if (g.error) return g.error
  const v = packageSchema.safeParse(await req.json().catch(() => null))
  if (!v.success) return errors.validation(v.error)
  try { return successResponse(await createPackage(v.data, g.user.id)) } catch (e) { return failure(e) }
}
