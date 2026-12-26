/** S2772: the family's side. GET = per child: courses to rate + «may we show your words?» · POST { studentId, classSectionId, stars, comment? } · PATCH { studentId, id, ok }. */
import { NextRequest } from 'next/server'
import { z } from 'zod'
import { requireSession } from '@/lib/academic/api-helpers'
import { errorResponse, errors, successResponse } from '@/lib/api-response'
import { prisma } from '@/lib/prisma'
import { assertGuardianAccessToStudent, getChildrenForGuardianUser } from '@/lib/academic/guardian'
import { askedFamily, dueRatings, familyAnswer, rateCourse } from '@/lib/course-rating/engine'
import { isYoungChild } from '@/lib/ratings/engine'
import { parentMay } from '@/lib/family/access'

const isParent = (role: string) => role === 'PARENT' || role === 'GUARDIAN'
/** the child this person may answer for: a parent his own children, a student himself */
async function mayAnswer(user: { id: string; role: string }, studentId: string) {
  if (isParent(user.role)) return (await assertGuardianAccessToStudent(user.id, studentId)) && (await parentMay(user.id, studentId, 'LEARNING'))
  return user.role === 'STUDENT' && !!(await prisma.student.findFirst({ where: { id: studentId, userId: user.id }, select: { id: true } })) && !(await isYoungChild(studentId))
}
export async function GET() {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const { id, role } = session.user
  if (!isParent(role) && role !== 'STUDENT') return errors.forbidden()
  const kids = isParent(role) ? await getChildrenForGuardianUser(id, 'LEARNING') : await prisma.student.findMany({ where: { userId: id }, select: { id: true, firstName: true, lastName: true } })
  if (role === 'STUDENT' && kids[0] && (await isYoungChild(kids[0].id))) return successResponse({ children: [] })
  const children = await Promise.all(kids.map(async (k) => ({ studentId: k.id, name: k.firstName, due: await dueRatings(k.id), asked: await askedFamily(k.id) })))
  return successResponse({ children: children.filter((c) => c.due.length || c.asked.length) })
}
const post = z.object({ studentId: z.string().min(1).max(40), classSectionId: z.string().min(1).max(40), stars: z.number().int().min(1).max(5), comment: z.string().max(600).nullish() })
export async function POST(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = post.safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  if (!(await mayAnswer(session.user, p.data.studentId))) return errors.forbidden()
  const r = await rateCourse({ studentId: p.data.studentId, classSectionId: p.data.classSectionId, stars: p.data.stars, comment: p.data.comment, userId: session.user.id, byRole: isParent(session.user.role) ? 'PARENT' : 'STUDENT' })
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
export async function PATCH(request: NextRequest) {
  const { session, error } = await requireSession()
  if (error || !session) return error!
  const p = z.object({ studentId: z.string().min(1).max(40), id: z.string().min(1).max(40), ok: z.boolean() }).safeParse(await request.json().catch(() => null))
  if (!p.success) return errors.validation(p.error)
  if (!(await mayAnswer(session.user, p.data.studentId))) return errors.forbidden()
  const r = await familyAnswer(p.data.studentId, p.data.id, p.data.ok, session.user.id, isParent(session.user.role) ? 'PARENT' : 'STUDENT')
  return r.ok === false ? errorResponse(r.code, r.message, r.status) : successResponse(r.value)
}
