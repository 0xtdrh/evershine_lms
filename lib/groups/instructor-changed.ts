import { prisma } from '@/lib/prisma'
import { activeUserIds } from '@/lib/users/active'
import { forgetPlaces } from '@/lib/places/server'
import { groupLabel, slotsText } from './gathering'

export interface InstructorNote { teacherId: string; title: string; message: string; titleAr: string; messageAr: string }

/** What the two instructors read when a group changes hands. Pure (tests/instructor-changed.test.ts). */
export function instructorNotes(g: { label: string; place: string; times: { en: string; ar: string } }, from: string | null, to: string | null): InstructorNote[] {
  if (from === to) return []
  const at = (t: string, place: string) => [t, place].filter(Boolean).join(' · ')
  return [
    ...(to ? [{ teacherId: to, title: 'A new group for you', message: `${g.label}: ${at(g.times.en, g.place)}`, titleAr: 'جروب جديد معاك', messageAr: `${g.label}: ${at(g.times.ar, g.place)}` }] : []),
    ...(from ? [{ teacherId: from, title: 'A group moved to another instructor', message: `${g.label} is not with you any more. The sessions you gave stay on your pay statement.`, titleAr: 'جروب راح لمدرب تاني', messageAr: `${g.label} مابقاش معاك. الحصص اللي إديتها فاضلة في كشف أجرك.` }] : []),
  ]
}

/** S2582: until now a group left one instructor and reached another without a word to either. Never throws.
 *  Both see their new list of groups at once (P25), not after the 30 s their places are kept. */
export async function tellInstructors(groupId: string, from: string | null, to: string | null, actorUserId: string): Promise<void> {
  try {
    if (from === to) return
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true, scheduleSlots: true, campus: { select: { name: true } } } })
    if (!g) return
    const notes = instructorNotes({ label: groupLabel(g), place: g.campus?.name ?? '', times: { en: slotsText(g.scheduleSlots, false), ar: slotsText(g.scheduleSlots, true) } }, from, to)
    const people = new Map((await prisma.teacher.findMany({ where: { id: { in: notes.map((n) => n.teacherId) } }, select: { id: true, userId: true } })).map((t) => [t.id, t.userId]))
    for (const u of people.values()) forgetPlaces(u)
    const active = new Set(await activeUserIds([...people.values()]))
    const data = notes.flatMap(({ teacherId, ...n }) => {
      const userId = people.get(teacherId)
      return userId && userId !== actorUserId && active.has(userId) ? [{ ...n, message: n.message.slice(0, 190), userId, type: 'GROUP_INSTRUCTOR', relatedId: groupId }] : []
    })
    if (data.length) await prisma.notification.createMany({ data })
  } catch (err) {
    console.error('[GROUP_INSTRUCTOR_NOTE]', err)
  }
}
