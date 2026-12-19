/** S1297: the student's own projects from our events whose link may go in the community (he presses, the review stays). */
import { successResponse } from '@/lib/api-response'
import { requireSession } from '@/lib/academic/api-helpers'
import { eventsOf } from '@/lib/events/after'
import { linkAllowed } from '@/lib/community/rules'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const { session, error } = await requireSession()
  if (error) return error
  const s = await prisma.student.findUnique({ where: { userId: session!.user.id }, select: { id: true } })
  if (!s) return successResponse([])
  return successResponse((await eventsOf(s.id)).filter((e) => e.projectUrl && linkAllowed(e.projectUrl)).slice(-6).map(({ id, titleEn, titleAr, projectUrl }) => ({ id, titleEn, titleAr, projectUrl })))
}
