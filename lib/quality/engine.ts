/** S2686 (server): quality visits — plan, write, share with the instructor, turn «to improve» into a task. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { canSeeTeacher, teacherWhere, loadPlaces, type Who } from '@/lib/places/server'
import { staffNames } from '@/lib/contacts/contact-log'
import { StaffError } from '@/lib/staff/engine'
import { average, visitDue, type Marks, type planVisitSchema, type writeVisitSchema } from './rules'
import type { z } from 'zod'

const KEY = 'quality.settings'
export const qualitySettings = async () => ({ everyMonths: 3, ...(await getSetting<{ everyMonths?: number }>(KEY, {})) })
export const saveQualitySettings = (v: { everyMonths: number }, userId: string) => setSetting(KEY, v, userId)
const name = (t: { firstName: string; lastName: string }) => `${t.firstName} ${t.lastName}`.trim()

export async function visitsBoard(viewer: Who & { role: string }) {
  const teachers = await prisma.teacher.findMany({ where: { AND: [teacherWhere(await loadPlaces(viewer)), { isActive: true }] }, select: { id: true, firstName: true, lastName: true, userId: true, subjectOfferings: { where: { classSection: { status: 'ACTIVE', isActive: true } }, select: { classSection: { select: { id: true, className: true, sectionName: true } } } } } })
  const [rows, s] = await Promise.all([prisma.qualityVisit.findMany({ where: { teacherId: { in: teachers.map((t) => t.id) } }, orderBy: { day: 'desc' }, take: 500 }), qualitySettings()])
  const who = await staffNames([...new Set(rows.map((r) => r.visitorId))]), today = cairoToday()
  return {
    settings: s, today,
    teachers: teachers.map((t) => {
      const mine = rows.filter((r) => r.teacherId === t.id), last = mine.find((r) => r.status === 'DONE') ?? null
      const groups = [...new Map(t.subjectOfferings.map((o) => [o.classSection.id, { id: o.classSection.id, label: `${o.classSection.className} ${o.classSection.sectionName}`.trim() }])).values()]
      return { id: t.id, me: t.userId === viewer.id, name: name(t), groups, last: last ? { day: last.day, score: average(last.marks as Marks | null) } : null, planned: mine.some((r) => r.status === 'PLANNED'), due: groups.length > 0 && visitDue(last?.day ?? null, today, s.everyMonths) }
    }).sort((a, b) => Number(b.due) - Number(a.due) || (a.last?.day ?? '').localeCompare(b.last?.day ?? '')),
    visits: rows.slice(0, 100).map((r) => ({ id: r.id, teacherId: r.teacherId, day: r.day, status: r.status, by: who.get(r.visitorId) ?? '', mine: r.visitorId === viewer.id, groupId: r.classSectionId, marks: r.marks as Marks | null, score: average(r.marks as Marks | null), good: r.good, improve: r.improve, shared: r.shared, note: r.note })),
  }
}
async function guard(viewer: Who & { role: string }, teacherId: string) {
  const t = await prisma.teacher.findUnique({ where: { id: teacherId }, select: { userId: true, isActive: true } })
  if (!t || !(await canSeeTeacher(viewer, teacherId))) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  if (t.userId === viewer.id) throw new StaffError('SELF', 'Nobody visits his own session · محدش بيقيّم حصته بنفسه')
  return t
}
export async function planVisit(viewer: Who & { role: string }, v: z.infer<typeof planVisitSchema>) {
  await guard(viewer, v.teacherId)
  if (v.day < cairoToday()) throw new StaffError('PAST', 'Choose today or later · اختار النهارده أو بعده')
  if (v.classSectionId && !(await prisma.subjectOffering.count({ where: { teacherId: v.teacherId, classSectionId: v.classSectionId } }))) throw new StaffError('BAD_GROUP', 'Not a group of his · الجروب ده مش معاه')
  // the instructor is NOT told before: a visit he expects shows nothing
  return prisma.qualityVisit.create({ data: { teacherId: v.teacherId, classSectionId: v.classSectionId || null, day: v.day, visitorId: viewer.id, note: v.note || null }, select: { id: true } })
}
export async function writeVisit(viewer: Who & { role: string }, id: string, v: z.infer<typeof writeVisitSchema>) {
  const row = await prisma.qualityVisit.findUnique({ where: { id } })
  if (!row) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  const t = await guard(viewer, row.teacherId)
  if (row.day > cairoToday()) throw new StaffError('EARLY', 'The visit is not today yet · الزيارة لسه ميعادها ماجاش')
  if (row.visitorId !== viewer.id && viewer.role !== 'SUPER_ADMIN') throw new StaffError('NOT_YOURS', 'Only who visited writes it · اللي زار بس اللي يكتب')
  const took = await prisma.qualityVisit.updateMany({ where: { id, status: 'PLANNED' }, data: { status: 'DONE', marks: v.marks, good: v.good || null, improve: v.improve || null, shared: v.share, doneAt: new Date() } })
  if (took.count !== 1) throw new StaffError('DONE', 'Already written · اتكتبت قبل كده', 409)
  if (v.share) {
    if (v.improve && v.taskBy) {
      const { saveTask } = await import('@/lib/work/engine')
      const task = await saveTask(viewer as never, null, { title: v.improve.slice(0, 200), notes: `زيارة جودة ${row.day}`, assigneeId: t.userId, dueDate: v.taskBy }).catch(() => null)
      if (task) await prisma.qualityVisit.update({ where: { id }, data: { taskId: task.id } })
    }
    const { notifyUsers } = await import('@/lib/notifications/events')
    await notifyUsers([t.userId], 'QUALITY_VISIT', { title: 'Notes on your session', titleAr: 'ملاحظات على حصتك', message: `${row.day}: ${average(v.marks)}/5. ${v.good}`.slice(0, 190), messageAr: `${row.day}: ${average(v.marks)}/5. ${v.good}`.slice(0, 190), relatedId: id })
  }
  return { id }
}
export async function dropVisit(viewer: Who & { role: string }, id: string) {
  const row = await prisma.qualityVisit.findUnique({ where: { id } })
  if (!row || (row.visitorId !== viewer.id && viewer.role !== 'SUPER_ADMIN') || !(await canSeeTeacher(viewer, row.teacherId))) throw new StaffError('NOT_FOUND', 'Not found · مش موجود', 404)
  if ((await prisma.qualityVisit.deleteMany({ where: { id, status: 'PLANNED' } })).count !== 1) throw new StaffError('DONE', 'A written visit stays · الزيارة المكتوبة بتفضل', 409)
  return { id }
}
/** What the instructor reads about himself. */
export const sharedVisits = async (teacherId: string) => (await prisma.qualityVisit.findMany({ where: { teacherId, status: 'DONE', shared: true }, orderBy: { day: 'desc' }, take: 10 })).map((r) => ({ id: r.id, day: r.day, score: average(r.marks as Marks | null), marks: r.marks as Marks | null, good: r.good, improve: r.improve }))
/** Today: my planned visits whose day came. */
export const visitsToWrite = (userId: string) => prisma.qualityVisit.count({ where: { visitorId: userId, status: 'PLANNED', day: { lte: cairoToday() } } })
