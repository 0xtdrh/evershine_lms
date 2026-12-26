/** S2733 «we need an instructor»: running groups with nobody (or whose instructor has a last day), and queues no one can teach. */
import { prisma } from '@/lib/prisma'
import type { Places } from '@/lib/places/rules'
import { allowsCampus } from '@/lib/places/rules'
import { getSetting } from '@/lib/settings/app-settings'
import { queues } from '@/lib/waiting/queues'
import { candidates, groupsForTake, taker, takeLabel, type TakeGroup } from './can-take'

export async function needed(places: Places) {
  const plans = await getSetting<Record<string, { lastDay: string }>>('staff.lastDays', {})
  const leaving = new Map((await prisma.teacher.findMany({ where: { userId: { in: Object.keys(plans) } }, select: { id: true, userId: true, firstName: true, lastName: true } })).map((t) => [t.id, { name: `${t.firstName} ${t.lastName}`.trim(), lastDay: plans[t.userId].lastDay }]))
  const rows = await prisma.classSection.findMany({
    where: { status: 'ACTIVE', isActive: true, kind: { not: 'RECORDED' }, OR: [{ subjectOfferings: { none: { teacher: { isActive: true } } } }, ...(leaving.size ? [{ subjectOfferings: { some: { teacherId: { in: [...leaving.keys()] } } } }] : [])] },
    select: { id: true, campusId: true, subjectOfferings: { select: { teacherId: true } } }, take: 200,
  })
  const mine = rows.filter((g) => allowsCampus(places, g.campusId)), full = await groupsForTake(mine.map((g) => g.id)), free = taker(), groups = []
  for (const g of full) {
    if (!Array.isArray(g.scheduleSlots) || !g.scheduleSlots.length) continue
    const now = mine.find((x) => x.id === g.id)!.subjectOfferings.map((o) => (o.teacherId ? leaving.get(o.teacherId) : undefined)).find(Boolean) ?? null
    const list = await candidates(g, [...leaving.keys()], free)
    groups.push({ id: g.id, label: takeLabel(g), place: g.campus?.name ?? '', level: g.level ? `${g.level.subject.name} · ${g.level.name}` : '', slots: g.scheduleSlots as { dayOfWeek: number; time: string }[], leaving: now, candidates: list.slice(0, 6), free: list.filter((c) => !c.why).length })
  }
  // a queue that is ready to open and nobody serving that place may teach the level
  const teach = new Map<string, boolean>(), waiting = []
  for (const q of await queues(places)) {
    if (!q.level || q.waiting < q.needed) continue
    const key = `${q.campus.id}|${q.level.id}`
    if (!teach.has(key)) {
      const [level, campus] = await Promise.all([
        prisma.level.findUnique({ where: { id: q.level.id }, select: { name: true, subjectId: true, subject: { select: { name: true, trackId: true } } } }),
        prisma.campus.findUnique({ where: { id: q.campus.id }, select: { name: true, partnerId: true } }),
      ])
      const wish: TakeGroup = { id: '-', className: '', sectionName: '', campusId: q.campus.id, scheduleSlots: [], sessionMinutes: null, levelId: q.level.id, campus: campus!, level }
      teach.set(key, (await candidates(wish, [...leaving.keys()], free)).length > 0)
    }
    if (!teach.get(key)) waiting.push({ key: q.key, place: q.campus.name, level: `${q.course.name} · ${q.level.name}`, children: q.waiting })
  }
  return { groups: groups.sort((a, b) => a.free - b.free), waiting }
}
export const neededCount = async (places: Places) => { const n = await needed(places); return n.groups.length + n.waiting.length }
