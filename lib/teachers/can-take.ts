/** S849 / S2523 / S2733: who can take a group — qualified for it, serves its place, and free at its times — with the reason when not. */
import { prisma } from '@/lib/prisma'
import { teachersOfPlaceWhere } from '@/lib/places/server'
import { getRoomsSettings } from '@/lib/rooms/engine'
import { groupTeachSlots, teacherHours, teacherSlots, travelPairs } from './availability'
import { teachProblem, type TeachSlot } from './work-hours'

const GROUP = { id: true, className: true, sectionName: true, campusId: true, scheduleSlots: true, sessionMinutes: true, levelId: true, campus: { select: { name: true, partnerId: true } }, level: { select: { name: true, subjectId: true, subject: { select: { name: true, trackId: true } } } } } as const
export const groupsForTake = (ids: string[]) => prisma.classSection.findMany({ where: { id: { in: ids } }, select: GROUP })
export type TakeGroup = Awaited<ReturnType<typeof groupsForTake>>[number]
export const takeLabel = (g: { className: string; sectionName: string }) => `${g.className} ${g.sectionName}`.trim()
const DAY = [['Sun', 'الأحد'], ['Mon', 'الاتنين'], ['Tue', 'التلات'], ['Wed', 'الأربع'], ['Thu', 'الخميس'], ['Fri', 'الجمعة'], ['Sat', 'السبت']]
export type Why = { en: string; ar: string } | null

/** Loads each instructor once, however many groups ask about him. `more` = groups given to him in the same step. */
export function taker() {
  const cache = new Map<string, Promise<{ hours: Awaited<ReturnType<typeof teacherHours>>; slots: TeachSlot[] }>>()
  const common = Promise.all([getRoomsSettings(), travelPairs()])
  const load = (id: string) => { if (!cache.has(id)) cache.set(id, Promise.all([teacherHours(id), teacherSlots(id)]).then(([hours, slots]) => ({ hours, slots }))); return cache.get(id)! }
  return async (teacherId: string, g: TakeGroup, more: TakeGroup[] = []): Promise<Why> => {
    const [settings, travel] = await common, t = await load(teacherId)
    const p = teachProblem(t.hours, groupTeachSlots(g), [...t.slots.filter((s) => s.groupId !== g.id), ...more.filter((x) => x.id !== g.id).flatMap((x) => groupTeachSlots(x))], settings.sessionMinutes, travel)
    if (!p) return null
    const [en, ar] = DAY[p.slot.dayOfWeek], with_ = p.other?.label ?? ''
    if (p.kind === 'HOURS') return { en: `${en} ${p.slot.time} is outside the working hours`, ar: `${ar} ${p.slot.time} برا ساعات شغله` }
    return p.kind === 'CLASH' ? { en: `${en} ${p.slot.time} clashes with ${with_}`, ar: `${ar} ${p.slot.time} متعارض مع ${with_}` } : { en: `${en}: teaches in another place that day (${with_})`, ar: `${ar}: في مكان تاني اليوم ده (${with_})` }
  }
}

export interface Candidate { teacherId: string; userId: string; name: string; why: Why }
const NOT_WRITTEN = { en: 'teaches this course now, but not written as able to teach it', ar: 'بيدرّس الكورس ده دلوقتي، بس مش مكتوب إنه يقدر يدرّسه' }
/** The free ones first. `teachingNow`: also who teaches this course today without the qualification written (said beside his name). */
export async function candidates(g: TakeGroup, except: string[] = [], free = taker(), teachingNow = false): Promise<Candidate[]> {
  const l = g.level
  const [quals, serve, now] = await Promise.all([
    prisma.teacherQualifiedSubject.findMany({ where: { OR: [...(g.levelId ? [{ levelId: g.levelId }] : []), ...(l ? [{ subjectId: l.subjectId }] : []), ...(l?.subject.trackId ? [{ trackId: l.subject.trackId }] : [])] }, select: { teacherId: true } }),
    prisma.teacher.findMany({ where: { AND: [teachersOfPlaceWhere(g.campusId), { isActive: true, OR: [{ partnerId: null }, { partnerId: g.campus?.partnerId ?? '-' }] }] }, select: { id: true, userId: true, firstName: true, lastName: true } }),
    teachingNow && l ? prisma.subjectOffering.findMany({ where: { teacherId: { not: null }, classSection: { status: 'ACTIVE', level: { subjectId: l.subjectId } } }, select: { teacherId: true }, distinct: ['teacherId'] }) : [],
  ])
  const ok = new Set(quals.map((q) => q.teacherId)), today = new Set(now.map((o) => o.teacherId)), out: Candidate[] = []
  for (const t of serve) if ((ok.has(t.id) || today.has(t.id)) && !except.includes(t.id)) out.push({ teacherId: t.id, userId: t.userId, name: `${t.firstName} ${t.lastName}`.trim(), why: (await free(t.id, g)) ?? (ok.has(t.id) ? null : NOT_WRITTEN) })
  return out.sort((a, b) => Number(!!a.why) - Number(!!b.why) || a.name.localeCompare(b.name))
}
