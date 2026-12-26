/** S2630 (owner 25/12): the old subjects screen gives an instructor only the times he really has, like the group page. */
import { prisma } from '@/lib/prisma'
import { checkTeacherForGroup } from '@/lib/teachers/availability'
import { clashAnswer } from './clash'

export async function offeringClash(user: { id: string; role: string }, teacherId: string | null | undefined, groupId: string, goAhead?: boolean): Promise<Response | null> {
  const g = teacherId ? await prisma.classSection.findUnique({ where: { id: groupId } }) : null
  const text = g && (await checkTeacherForGroup(teacherId!, g))
  return text ? clashAnswer(user, [{ hard: true, text }], goAhead, { entityType: 'ClassSection', entityId: groupId, more: { teacherId } }) : null
}
