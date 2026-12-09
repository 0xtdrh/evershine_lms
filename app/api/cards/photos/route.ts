/** GET /api/cards/photos — 9/12: the branch's card work: photos the families sent (to approve) + cards to print again (lost). documents:create (the front desk prints cards), places-limited. */
import { successResponse } from '@/lib/api-response'
import { cardUser } from '@/lib/cards/http'
import { cardsToPrint, pendingPhotos } from '@/lib/cards/phone'
import { loadPlaces, visibleStudentIds } from '@/lib/places/server'
import { prisma } from '@/lib/prisma'

export async function GET() {
  const u = await cardUser('create')
  if ('error' in u) return u.error
  const ids = await visibleStudentIds(await loadPlaces(u.user))
  const [photos, print] = await Promise.all([pendingPhotos(ids), cardsToPrint(ids)])
  const st = await prisma.student.findMany({ where: { id: { in: print.map((p) => p.studentId) } }, select: { id: true, firstName: true, lastName: true, registrationNumber: true } })
  const by = new Map(st.map((s) => [s.id, s]))
  return successResponse({ photos, print: print.map((p) => ({ ...p, student: by.get(p.studentId) ?? null })).filter((p) => p.student) })
}
