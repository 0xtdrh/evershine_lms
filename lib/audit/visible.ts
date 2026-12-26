/**
 * Whose changes a person reads in the change log. Everyone with every place: all (null). Someone limited to places: the
 * people who work ONLY in those places (+ himself). Security night 25/12: the owner / an all-places account whose own file
 * says «branch A» used to count as «a person of branch A», so its manager read the changes he made in every other branch
 * (children's medical notes and phones, salaries). Server-only.
 */
import { prisma } from '@/lib/prisma'
import { loadPlaces, type Who } from '@/lib/places/server'
import { userWhere } from '@/lib/places/rules'

export async function auditActorIds(user: Who): Promise<string[] | null> {
  const p = await loadPlaces(user)
  if (p.all) return null
  const outside = { campusId: { notIn: p.campusIds.length ? p.campusIds : ['__none__'] } }
  const rows = await prisma.user.findMany({
    where: {
      OR: [
        { id: user.id },
        {
          role: { not: 'SUPER_ADMIN' }, allLocations: false,
          placeAccess: { none: outside },
          NOT: [
            { admin: outside }, { branchManager: outside }, { secretary: outside }, { teacher: outside }, { accountant: outside }, { marketingStaff: outside },
            { accountant: { campusId: null } }, { marketingStaff: { campusId: null } }, // no place = every place
          ],
          ...userWhere(p, user.id),
        },
      ],
    },
    select: { id: true },
  })
  return rows.map((u) => u.id)
}
