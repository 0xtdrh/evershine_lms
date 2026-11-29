import { prisma } from '@/lib/prisma'

/** Students linked to a parent or guardian user account. */
/** X13: `area` leaves out the children whose area the branch switched off for this parent (separated parents). */
export async function getChildrenForGuardianUser(userId: string, area?: 'MONEY' | 'LEARNING' | 'MEDIA' | 'REQUESTS') {
  const without = area ? await (await import('@/lib/family/access')).childrenWithout(userId, area) : []
  return prisma.student.findMany({
    where: {
      OR: [
        { parents: { some: { userId } } },
        { guardians: { some: { userId } } },
      ],
      isActive: true,
      ...(without.length && { id: { notIn: without } }),
    },
    select: {
      id: true,
      firstName: true,
      lastName: true,
      registrationNumber: true,
      rollNumber: true,
      profilePicture: true,
      campus: { select: { name: true } },
      batch: { select: { name: true } },
      class: { select: { name: true, shift: true } },
      deliveryMode: true,
      shift: true,
      house: { select: { name: true, color: true } },
    },
    orderBy: { firstName: 'asc' },
  })
}

export async function assertGuardianAccessToStudent(
  userId: string,
  studentId: string
): Promise<boolean> {
  const child = await prisma.student.findFirst({
    where: {
      id: studentId,
      OR: [
        { parents: { some: { userId } } },
        { guardians: { some: { userId } } },
      ],
    },
    select: { id: true },
  })
  return !!child
}
