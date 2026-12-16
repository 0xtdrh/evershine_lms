/**
 * W01 (owner 15/12): on a family's course card, EVERY way the course is taught and where it stands for them:
 * at a branch (which branches: a group with a seat, or full → the waiting list), live online (a group / the waiting list),
 * recorded (open now / soon — S1033: soon only when the course page says so). Only the places this family may book (W20: a partner's family sees that partner's places).
 * Never times, instructors or prices (those are in the booking window).
 */
import { prisma } from '@/lib/prisma'
import { groupSeats } from '@/lib/groups/capacity'
import { bookableGroupPlaces, partnerOnlyFor } from '@/lib/partners/join'

export type WayState = 'OPEN' | 'WAITING' | 'SOON'
export interface CourseWays {
  branch: { place: string; state: WayState }[] | WayState | null
  online: WayState | null
  recorded: WayState | null
}
type Course = { courseIds: string[]; modes: { online: boolean; recorded: boolean; branch: boolean }; allowedModes?: { online: boolean; recorded: boolean; branch: boolean }; control?: { recordedSoon?: boolean } }

export async function courseWays(courses: Course[], partnerId: string | null): Promise<CourseWays[]> {
  const only = await partnerOnlyFor(partnerId)
  const ids = [...new Set(courses.flatMap((c) => c.courseIds))]
  const groups = ids.length ? await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, kind: { not: 'RECORDED' }, level: { subjectId: { in: ids } }, OR: bookableGroupPlaces(partnerId, only) as never },
    select: { id: true, campus: { select: { name: true, kind: true } }, level: { select: { subjectId: true } } },
    take: 200,
  }) : []
  const free = new Map<string, boolean>()
  await Promise.all(groups.map(async (g) => { const s = await groupSeats(g.id).catch(() => null); free.set(g.id, !!s && !s.full) }))
  return courses.map((c) => {
    const allowed = c.allowedModes ?? c.modes
    const mine = groups.filter((g) => g.level?.subjectId && c.courseIds.includes(g.level.subjectId))
    const places = new Map<string, WayState>()
    for (const g of mine.filter((x) => x.campus.kind !== 'ONLINE')) {
      if (places.get(g.campus.name) !== 'OPEN') places.set(g.campus.name, free.get(g.id) ? 'OPEN' : 'WAITING')
    }
    const online = mine.filter((x) => x.campus.kind === 'ONLINE')
    return {
      branch: places.size ? [...places.entries()].map(([place, state]) => ({ place, state })) : allowed.branch ? 'WAITING' : null,
      online: online.some((g) => free.get(g.id)) ? 'OPEN' : allowed.online ? 'WAITING' : null,
      // S1033: «soon» only when the owner ticked it on this course (allowed alone was on every course)
      recorded: c.modes.recorded ? 'OPEN' : allowed.recorded && c.control?.recordedSoon ? 'SOON' : null,
    }
  })
}
