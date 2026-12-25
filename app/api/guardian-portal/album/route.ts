/** S2402: the family's album of one child. GET ?studentId= = consent (what applies + my own answer) + photos this child is in · PUT ?studentId= { album, marketing } = this parent's answer; a «no» from the other one still wins (S2497). */
import { NextRequest } from 'next/server'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { assertGuardianAccessToStudent } from '@/lib/academic/guardian'
import { parentMay } from '@/lib/family/access'
import { familyAlbum, familyConsent } from '@/lib/albums/engine'
import { failed } from '@/lib/albums/http'

export const dynamic = 'force-dynamic'

/** A parent of this child whose photos area is open (X13). */
async function parent(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return { error: error! }
  const studentId = req.nextUrl.searchParams.get('studentId')
  if (!['PARENT', 'GUARDIAN'].includes(session.user.role) || !studentId || !(await assertGuardianAccessToStudent(session.user.id, studentId))) return { error: errors.forbidden() }
  if (!(await parentMay(session.user.id, studentId, 'MEDIA'))) return { error: errors.forbidden('The branch handles this with the other parent · الفرع بيتابع ده مع ولي الأمر التاني') }
  return { userId: session.user.id, studentId }
}

export async function GET(req: NextRequest) {
  const p = await parent(req)
  if ('error' in p) return p.error
  try { return successResponse(await familyAlbum(p.studentId, p.userId)) } catch (e) { return failed(e) }
}

export async function PUT(req: NextRequest) {
  const p = await parent(req)
  if ('error' in p) return p.error
  try { return successResponse(await familyConsent(p.userId, p.studentId, await req.json().catch(() => null))) } catch (e) { return failed(e) }
}
