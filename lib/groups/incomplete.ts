/**
 * F15 (owner 14/11 + 29/11): «الجروبات اللي مش كاملة» — every group that has not started and is still under its minimum
 * (a new group, or a next month whose continuing students are fewer than the minimum). For each: how many / the minimum,
 * the expected start, the waiting list that could fill it, and the nearest group it can JOIN NOW (same level, same month,
 * at most one session ahead, room for everyone). Decisions reuse the start API (postpone / start anyway / cancel) — «merge
 * now» = cancel with every student MOVED to that group (money handled by the same cancel code: paid → wallet → new invoice).
 * Who: the place's people (places), merge by a manager or branch manager (group_start:delete).
 */

import { prisma } from '@/lib/prisma'
import { requestPlaces } from '@/lib/places/server'
import { groupStart } from './start'
import { availableGroups } from './capacity'
import { formerStudents, gatheringView } from './gathering'
import { bestSolution } from './gathering-rules'
import { joinCandidates, joinView } from './gather-join'

type User = { id: string; role: string; campusId?: string | null }

export async function incompleteGroups(user: User, campusId?: string | null) {
  const places = await requestPlaces(user as never, campusId ?? null)
  const { groupWhere } = await import('@/lib/places/rules')
  // owner 13/12: a next month that started with one seat missing stays listed while we fill it
  const filling = (await prisma.groupGathering.findMany({ where: { status: 'OPEN', held: false }, select: { groupId: true }, take: 300 })).map((t) => t.groupId)
  const rows = await prisma.classSection.findMany({
    where: { AND: [groupWhere(places as never), { kind: 'GROUP', status: 'ACTIVE', isActive: true, cancelledAt: null, levelId: { not: null }, OR: [{ startDate: null, startConfirmedAt: null }, { id: { in: filling } }] }] },
    select: { id: true, className: true, sectionName: true, campusId: true, levelId: true, currentCycleNumber: true, scheduleSlots: true, campus: { select: { name: true } }, level: { select: { name: true, subject: { select: { name: true } } } } },
    orderBy: { createdAt: 'asc' },
    take: 300,
  })
  const out = []
  for (const g of rows) {
    const s = await groupStart(g.id)
    const running = filling.includes(g.id)
    if (running ? s.missing <= 0 : s.state !== 'WAITING_COUNT') continue
    const waiting = await prisma.waitingListEntry.count({ where: { status: 'WAITING', OR: [{ classSectionId: g.id }, { classSectionId: null, levelId: g.levelId, campusId: g.campusId }] } })
    // where it can join now: same level and month, has room for all, started at most one session ago
    const cands = running ? [] : (await availableGroups(g.levelId!, { excludeId: g.id, where: { currentCycleNumber: g.currentCycleNumber, cancelledAt: null } }))
      .filter((c) => c.free === null || c.free >= s.count)
    const mergeInto = []
    for (const c of cands.slice(0, 8)) {
      const held = c.started ? await prisma.enrollmentAttendanceRecord.groupBy({ by: ['attendanceDate'], where: { studentEnrollment: { classSectionId: c.id } } }).then((r) => r.length).catch(() => 0) : 0
      if (held > 1) continue
      mergeInto.push({ id: c.id, label: c.label, campus: c.campus?.name ?? '', teacher: c.teacher, count: c.count, free: c.free, held, sameBranch: c.campus?.id === g.campusId })
    }
    mergeInto.sort((a, b) => Number(b.sameBranch) - Number(a.sameBranch) || a.held - b.held)
    const studentIds = (await prisma.studentEnrollment.findMany({ where: { classSectionId: g.id, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, select: { studentId: true } })).map((e) => e.studentId)
    const gathering = await gatheringView(g.id)
    const [join, gatherWith] = gathering?.held ? await Promise.all([joinView(g.id), joinCandidates(g.id)]) : [null, []]
    const former = gathering ? await formerStudents(g.levelId!, g.campusId) : []
    const openOffers = gathering?.offers.filter((o) => o.status === 'OFFERED').length ?? 0
    const asked = new Set(gathering?.offers.map((o) => o.studentId))
    out.push({
      id: g.id, name: `${g.className} ${g.sectionName}`.trim(), branch: g.campus?.name ?? '', level: g.level ? `${g.level.subject?.name ?? ''} › ${g.level.name}` : '',
      month: g.currentCycleNumber, nextMonth: g.currentCycleNumber > 1, count: s.count, min: s.min, missing: s.missing, expectedStartDate: s.expectedStartDate,
      firstSession: s.firstSession, startAnywayAllowed: s.startAnywayAllowed, waiting,
      running, gathering, former, join, gatherWith,
      best: bestSolution({ missing: s.missing, openOffers, waiting: gathering ? Math.max(0, waiting - asked.size) : waiting, canJoin: mergeInto.length, canGather: gatherWith.length, former: former.length, due: !!gathering && gathering.stage !== 'WAIT', startAllowed: s.startAnywayAllowed }),
      mergeInto: mergeInto.slice(0, 3), studentIds,
    })
  }
  return out
}
