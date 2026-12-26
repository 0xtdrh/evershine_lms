/** S2682: who works in these days — everybody the viewer sees, who is away (leave / absence), who stands in, who opened the system. */
import { prisma } from '@/lib/prisma'
import { cairoToday } from '@/lib/dates/cairo'
import { checkPermission } from '@/lib/rbac'
import type { Who } from '@/lib/places/server'
import { deputyList } from '@/lib/approvals/engine'
import { staffList } from './engine'

export type Away = { userId: string; from: string; to: string; kind: 'LEAVE' | 'ABSENCE'; type: string | null; waiting: boolean }
const ymd = (d: Date) => d.toISOString().slice(0, 10)

export async function staffDays(viewer: Who & { role: string }, from: string, to: string) {
  const people = (await staffList(viewer, { status: 'ALL' })).filter((p) => p.status !== 'STOPPED' && p.role !== 'SUPER_ADMIN')
  const ids = people.map((p) => p.id), today = cairoToday(), span = { lte: new Date(`${to}T23:59:59.999Z`) }, start = new Date(`${from}T00:00:00.000Z`)
  const teachers = new Map(people.filter((p) => p.teacherId).map((p) => [p.teacherId!, p.id]))
  const why = checkPermission(viewer.role as never, 'leaves', 'approve') // the kind of a leave (sick…) is for who decides it
  const [leaves, absences, seen, deputies] = await Promise.all([
    prisma.leaveRequest.findMany({ where: { applicantId: { in: ids }, onBehalfOfStudentId: null, status: { in: ['APPROVED', 'PENDING'] }, startDate: span, endDate: { gte: start } }, select: { applicantId: true, startDate: true, endDate: true, leaveType: true, status: true } }),
    // an absence opened by a leave (id lv-…) is that leave
    prisma.teacherAbsence.findMany({ where: { teacherId: { in: [...teachers.keys()] }, status: { in: ['APPROVED', 'PENDING'] }, date: { gte: start, ...span }, NOT: { id: { startsWith: 'lv-' } } }, select: { teacherId: true, date: true, scope: true, status: true } }),
    from <= today && today <= to ? prisma.userActivityDay.findMany({ where: { userId: { in: ids }, day: new Date(`${today}T00:00:00.000Z`) }, select: { userId: true, firstAt: true } }) : [],
    deputyList(viewer),
  ])
  const away: Away[] = [
    ...leaves.map((l) => ({ userId: l.applicantId, from: ymd(l.startDate), to: ymd(l.endDate), kind: 'LEAVE' as const, type: why ? l.leaveType : null, waiting: l.status === 'PENDING' })),
    ...absences.map((a) => ({ userId: teachers.get(a.teacherId)!, from: ymd(a.date), to: ymd(a.date), kind: 'ABSENCE' as const, type: a.scope === 'FULL_DAY' ? null : 'ONE_SESSION', waiting: a.status === 'PENDING' })),
  ]
  return {
    from, to, today, away,
    people: people.map((p) => ({ id: p.id, name: p.name, role: p.role, title: p.title, teacherId: p.teacherId, places: p.places.map((x) => x.name), allPlaces: p.allPlaces, seenAt: seen.find((s) => s.userId === p.id)?.firstAt ?? null })),
    deputies: deputies.filter((d) => d.state !== 'ENDED' && d.fromDate <= to && d.toDate >= from).map((d) => ({ userId: d.userId, name: d.name, deputy: d.deputy, from: d.fromDate, to: d.toDate })),
  }
}
