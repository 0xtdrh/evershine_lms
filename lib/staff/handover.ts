/** S849 / S2523: an instructor leaves — a substitute per group in ONE step, with every clash shown before anybody presses. */
import { prisma } from '@/lib/prisma'
import { candidates, groupsForTake, taker, takeLabel, type TakeGroup } from '@/lib/teachers/can-take'
import { canSeeGroup, type Who } from '@/lib/places/server'
import { StaffError } from './engine'

export type GroupTo = { groupId: string; teacherId: string | null }
const groupIds = async (teacherId: string) => (await prisma.subjectOffering.findMany({ where: { teacherId, classSection: { status: 'ACTIVE' } }, select: { classSectionId: true }, distinct: ['classSectionId'] })).map((o) => o.classSectionId)

/** His running groups, each with who can take it (free first). */
export async function handoverList(userId: string) {
  const t = await prisma.teacher.findUnique({ where: { userId }, select: { id: true } })
  if (!t) return []
  const groups = await groupsForTake(await groupIds(t.id)), free = taker(), out = []
  for (const g of groups) out.push({ id: g.id, label: takeLabel(g), place: g.campus?.name ?? '', slots: g.scheduleSlots, candidates: await candidates(g, [t.id], free, true) })
  return out
}
/** Checks the choices against each other too (two groups at the same hour for the same person). Returns what is wrong; throws on what is never allowed. */
export async function checkHandover(viewer: Who, fromTeacherId: string, list: GroupTo[]): Promise<{ groupId: string; en: string; ar: string }[]> {
  const his = new Set(await groupIds(fromTeacherId)), to = list.filter((x) => x.teacherId), free = taker()
  const [groups, teachers] = await Promise.all([groupsForTake(list.map((x) => x.groupId)), prisma.teacher.findMany({ where: { id: { in: to.map((x) => x.teacherId!) } }, select: { id: true, isActive: true, firstName: true, lastName: true, partnerId: true } })])
  const problems: { groupId: string; en: string; ar: string }[] = [], given = new Map<string, TakeGroup[]>()
  for (const x of to) {
    const g = groups.find((y) => y.id === x.groupId), t = teachers.find((y) => y.id === x.teacherId)
    if (!g || !his.has(x.groupId) || !(await canSeeGroup(viewer, x.groupId))) throw new StaffError('BAD_GROUP', 'Not a running group of his · الجروب ده مش معاه', 400)
    if (!t?.isActive || t.id === fromTeacherId || (t.partnerId && t.partnerId !== (g.campus?.partnerId ?? null))) throw new StaffError('BAD_HANDOVER', 'Choose an instructor who works now · اختار مدرب شغّال')
    const name = `${t.firstName} ${t.lastName}`.trim(), say = (en: string, ar: string) => problems.push({ groupId: g.id, en: `${takeLabel(g)} → ${name}: ${en}`, ar: `${takeLabel(g)} ← ${name}: ${ar}` })
    const why = await free(t.id, g, given.get(t.id))
    if (why) say(why.en, why.ar)
    if (g.level && !(await prisma.teacherQualifiedSubject.count({ where: { teacherId: t.id, OR: [{ levelId: g.levelId }, { subjectId: g.level.subjectId }, ...(g.level.subject.trackId ? [{ trackId: g.level.subject.trackId }] : [])] } }))) say('not written as able to teach this level', 'مش مكتوب إنه يقدر يدرّس المستوى ده')
    given.set(t.id, [...(given.get(t.id) ?? []), g])
  }
  return problems
}
