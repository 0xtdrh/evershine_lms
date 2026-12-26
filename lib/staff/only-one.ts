/** S2730: «if somebody is away for a week, what stops?» — decisions, groups and work that only ONE working person can do. */
import { prisma } from '@/lib/prisma'
import type { Who } from '@/lib/places/server'
import { onlyOne } from '@/lib/approvals/rules'
import { resourceName } from '@/lib/admin/permission-labels'
import { effectivePermissions, staffList } from './engine'

/** The decisions somebody must take every week. */
const DECISIONS: [string, string][] = [['refunds', 'approve'], ['expenses', 'approve'], ['payment_voids', 'approve'], ['salaries', 'approve'], ['leaves', 'approve'], ['teacher_absences', 'approve'], ['treasury', 'approve'], ['admissions', 'approve'], ['fees', 'create'], ['month_close', 'create']]
type Job = { key: string; kind: 'DECISION' | 'GROUP' | 'COMPLAINT'; en: string; ar: string }

export async function whatStops(viewer: Who & { role: string }) {
  const people = (await staffList(viewer, { status: 'ALL' })).filter((p) => p.status !== 'STOPPED')
  const perms = new Map(await Promise.all(people.map(async (p) => [p.id, (await effectivePermissions(p.id))?.table ?? []] as const)))
  const jobs: (Job & { holders: string[] })[] = DECISIONS.map(([r, a]) => ({
    key: `${r}:${a}`, kind: 'DECISION', en: `${resourceName(r, false)}: ${a === 'create' ? 'recording' : 'approving'}`, ar: `${a === 'create' ? 'تسجيل' : 'الموافقة على'} ${resourceName(r, true)}`,
    holders: people.filter((p) => p.role === 'SUPER_ADMIN' || perms.get(p.id)!.find((x) => x.resource === r)?.actions.find((x) => x.action === a)?.allowed).map((p) => p.id),
  }))
  const teachers = people.filter((p) => p.teacherId)
  const [groups, quals] = await Promise.all([
    prisma.classSection.findMany({ where: { isActive: true, status: 'ACTIVE', levelId: { not: null }, subjectOfferings: { some: { teacherId: { in: teachers.map((t) => t.teacherId!) } } } }, select: { id: true, className: true, sectionName: true, levelId: true, level: { select: { subjectId: true, subject: { select: { trackId: true } } } }, subjectOfferings: { select: { teacherId: true } } } }),
    prisma.teacherQualifiedSubject.findMany({ where: { teacherId: { in: teachers.map((t) => t.teacherId!) } }, select: { teacherId: true, trackId: true, subjectId: true, levelId: true } }),
  ])
  for (const g of groups) {
    const can = teachers.filter((t) => g.subjectOfferings.some((o) => o.teacherId === t.teacherId) || quals.some((q) => q.teacherId === t.teacherId && (q.levelId ? q.levelId === g.levelId : q.subjectId ? q.subjectId === g.level?.subjectId : !!q.trackId && q.trackId === g.level?.subject.trackId)))
    const label = `${g.className} ${g.sectionName}`.trim()
    jobs.push({ key: `g:${g.id}`, kind: 'GROUP', en: `${label}: nobody else is qualified for this level`, ar: `${label}: محدش غيره مؤهل للمستوى ده`, holders: can.map((t) => t.id) })
  }
  const stops = onlyOne(jobs), { deputiesOf } = await import('@/lib/approvals/engine'), deputies = await deputiesOf(people.map((p) => p.id))
  return people.filter((p) => stops.has(p.id)).map((p) => ({ id: p.id, name: p.name, role: p.role, hasDeputy: deputies.has(p.id), jobs: stops.get(p.id)!.map(({ key, kind, en, ar }) => ({ key, kind, en, ar })) })).sort((a, b) => b.jobs.length - a.jobs.length)
}
