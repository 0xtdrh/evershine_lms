/**
 * Security night 25/12: the older «add to a group» routes (POST /api/student-enrollments, POST /api/students/[id]/enrollments)
 * enrolled without looking at the seats or at the group's state, so a full (or finished) group still took students there while
 * /api/groups/[id]/students refused them. Same two rules here, inside the same seat lock. Server-only.
 */
import { prisma } from '@/lib/prisma'
import { errorResponse, errors } from '@/lib/api-response'
import { groupSeats, seatKeptFor, withSeatLock } from './capacity'

export async function enrollIfRoom<T>(groupId: string, studentId: string, enrol: () => Promise<T>): Promise<{ response: Response } | { value: T }> {
  const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { status: true, isActive: true, cancelledAt: true } })
  if (!g) return { response: errors.notFound('Group') }
  if (g.status !== 'ACTIVE' || !g.isActive || g.cancelledAt) {
    return { response: errorResponse('GROUP_CLOSED', 'This group is finished or cancelled: choose its next group · الجروب ده خلص أو اتلغى: اختار الجروب اللي بعده', 409) }
  }
  return withSeatLock(groupId, async () => {
    const seats = await groupSeats(groupId)
    if (seats.full && !(seats.max != null && seats.count <= seats.max && (await seatKeptFor(studentId, groupId)))) {
      return { response: errorResponse('GROUP_FULL', `This group is full (${seats.count}/${seats.max}): use its page to put the student on its waiting list or add anyway · الجروب كامل (${seats.count}/${seats.max}): من صفحته تقدر تحطه في الانتظار أو تضيفه برضه`, 409) }
    }
    return { value: await enrol() }
  })
}
