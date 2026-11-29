/**
 * 9-ب: free courses open to every student. GET ?studentId= — the student (own) or the parent (each child, learning
 * allowed): the open courses not joined yet + the ones joined (progress, «book the full course» from half way).
 * Without studentId a parent gets every child.
 */

import { NextRequest } from 'next/server'
import { prisma } from '@/lib/prisma'
import { errors, successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { openCoursesFor } from '@/lib/recorded/open'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const role = session.user.role
  const wanted = req.nextUrl.searchParams.get('studentId')
  if (role === 'STUDENT') {
    const s = await prisma.student.findFirst({ where: { userId: session.user.id }, select: { id: true, firstName: true } })
    if (!s || (wanted && wanted !== s.id)) return errors.forbidden()
    return successResponse([{ studentId: s.id, child: s.firstName, ...(await openCoursesFor(s.id)) }])
  }
  if (role === 'PARENT' || role === 'GUARDIAN') {
    const kids = (await getChildrenForGuardianUser(session.user.id, 'LEARNING')).filter((k) => !wanted || k.id === wanted)
    return successResponse(await Promise.all(kids.map(async (k) => ({ studentId: k.id, child: k.firstName, ...(await openCoursesFor(k.id)) }))))
  }
  return errors.forbidden()
}
