import { prisma } from '@/lib/prisma'
import { activeUserIds } from '@/lib/users/active'
import { forgetPlaces } from '@/lib/places/server'
import { groupLabel, slotsText } from './gathering'
import { notifyFamiliesOnce, type NotifyContent } from '@/lib/notifications/events'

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

/** S2589 (owner 26/12): what a family reads — the new instructor's first name, one message for all its children of the group. Pure. */
export function familyNote(t: { firstName: string; female: boolean }, group: string, started: boolean, kids: { en: string; ar: string }): Omit<NotifyContent, 'relatedId'> {
  const ar = `${t.female ? 'المدرّبة' : 'المدرب'} ${t.firstName}`
  return {
    title: 'A new instructor',
    message: started ? `From the next session, ${t.firstName} will be with ${kids.en} in ${group}. Same time, same place.` : `${t.firstName} will be the instructor of ${kids.en} in ${group}.`,
    titleAr: t.female ? 'مدرّبة جديدة' : 'مدرب جديد',
    messageAr: started ? `من الحصة الجاية ${ar} مع ${kids.ar} في ${group}. نفس الميعاد ونفس المكان.` : `${ar} ${t.female ? 'هتكون' : 'هيكون'} مع ${kids.ar} في ${group}.`,
  }
}

/** The families of a running group hear that its instructor changed; not the ones a school talks to itself, nor a first instructor. */
async function tellFamilies(groupId: string, to: string): Promise<void> {
  const [g, t] = await Promise.all([
    prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true, status: true, cancelledAt: true, familyMessages: true, startDate: true, enrollments: { where: { status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, select: { studentId: true } } } }),
    prisma.teacher.findUnique({ where: { id: to }, select: { firstName: true, gender: true } }),
  ])
  if (!g || !t || g.status !== 'ACTIVE' || g.cancelledAt || g.familyMessages === false || !g.enrollments.length) return
  await notifyFamiliesOnce(g.enrollments.map((e) => e.studentId), 'INSTRUCTOR_CHANGED', (kids) => ({ ...familyNote({ firstName: t.firstName, female: t.gender === 'FEMALE' }, groupLabel(g), !!g.startDate, kids), relatedId: groupId }))
}

/** S2582: until now a group left one instructor and reached another without a word to either. Never throws.
 *  Both see their new list of groups at once (P25), not after the 30 s their places are kept. */
export async function tellInstructors(groupId: string, from: string | null, to: string | null, actorUserId: string, /** he left the company: his groups change hands though he is not told himself */ handedOver = false): Promise<void> {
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
    if (to && (from || handedOver)) await tellFamilies(groupId, to)
  } catch (err) {
    console.error('[GROUP_INSTRUCTOR_NOTE]', err)
  }
}
