/**
 * Group capacity + per-group waiting list (phase A, docs/design-phase-a.md).
 *  - ClassSection.maxStudents: most students allowed (null = no limit)
 *  - a full group refuses new students unless the user has group_capacity:approve
 *    ("add anyway"), or staff choose "put on this group's waiting list"
 *    (WaitingListEntry with classSectionId)
 *  - when a seat frees up and someone is waiting, staff are notified
 *  - waiting students can be offered other groups of the same course + level
 *    that have free seats
 * Server-only.
 */

import type { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { seatLimit } from '@/lib/rooms/rules'
import { groupRoomCapacities } from '@/lib/rooms/engine'
import { getActiveAcademicYear } from '@/lib/academic/engine'
import { pickGroupInstructorOffering } from './instructor'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { staffOfPlaceOptions } from '@/lib/places/server'
import { joinQueue } from '@/lib/waiting/engine'

type Db = Prisma.TransactionClient | typeof prisma

/** count = seats taken (in + waiting to pay + offered to the queue, د6); awaiting = of those, still waiting to pay (final test 14/11: shown apart) */
export interface Seats { max: number | null; count: number; free: number | null; full: boolean; waiting: number; awaiting?: number; offers?: number }

export async function groupSeats(classSectionId: string, db: Db = prisma): Promise<Seats> {
  const [g, byStatus, waiting] = await Promise.all([
    db.classSection.findUnique({ where: { id: classSectionId }, select: { maxStudents: true, scheduleSlots: true } }),
    // six phases E: a student waiting to pay still holds the seat
    db.studentEnrollment.groupBy({ by: ['status'], where: { classSectionId, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, _count: { _all: true } }),
    db.waitingListEntry.count({ where: { classSectionId, status: 'WAITING' } }),
  ])
  // د6 S421: a seat offered to the first family in the queue is taken until the offer ends
  // 14/12: the same for a seat offered while the group is being completed (it was counted free: somebody else could take it)
  const now = new Date()
  const [queueOffers, gatherOffers] = await Promise.all([
    waiting ? db.waitingListEntry.count({ where: { classSectionId, status: 'WAITING', offerUntil: { gt: now } } }) : 0,
    db.gatherOffer.count({ where: { groupId: classSectionId, status: 'OFFERED', offerUntil: { gt: now } } }),
  ])
  const offers = queueOffers + gatherOffers
  // 13/12: the students of a group that is joining this one already have their seats here
  const joining = await db.groupGathering.findMany({ where: { joinGroupId: classSectionId, status: 'OPEN' }, select: { groupId: true } })
  const joiners = joining.length ? await db.studentEnrollment.count({ where: { classSectionId: { in: joining.map((j) => j.groupId) }, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } } }) : 0
  const awaiting = byStatus.find((r) => r.status === 'AWAITING_PAYMENT')?._count._all ?? 0
  const count = byStatus.reduce((n, r) => n + r._count._all, 0) + offers + joiners
  // a02 batch 3: never more students than the smallest room the group uses
  const max = seatLimit(g?.maxStudents ?? null, g ? await groupRoomCapacities(g.scheduleSlots) : [])
  const free = max == null ? null : Math.max(0, max - count)
  return { max, count, free, full: max != null && count >= max, waiting, awaiting, offers }
}

/**
 * Final test X07 (22/11): two families took the LAST seat at the same moment and both got in (2 of 3 rounds) — the
 * "is there room?" check and the insert were two separate steps. Anything that checks the seats and then enrols a
 * student runs inside this lock: one at a time per group (a MySQL named lock, held on its own connection for the whole
 * job; the job itself may use any connection). A different group never waits for this one.
 */
export async function withSeatLock<T>(classSectionId: string, fn: () => Promise<T>): Promise<T> {
  const name = `tn-seat:${classSectionId}`.slice(0, 64)
  return prisma.$transaction(async (tx) => {
    const got = await tx.$queryRaw<{ ok: number | bigint | null }[]>`SELECT GET_LOCK(${name}, 20) AS ok`
    if (Number(got[0]?.ok) !== 1) throw new Error('This group is busy right now, please try again · الجروب مشغول دلوقتي، جرّب تاني')
    try {
      return await fn()
    } finally {
      await tx.$queryRaw`SELECT RELEASE_LOCK(${name})`.catch(() => undefined)
    }
  }, { timeout: 90_000, maxWait: 30_000 })
}

/** Puts a student on a full group's waiting list (no duplicates). */
export async function waitForGroup(studentId: string, classSectionId: string, userId: string, notes?: string | null) {
  const g = await prisma.classSection.findUnique({
    where: { id: classSectionId },
    select: { campusId: true, levelId: true, level: { select: { subjectId: true } } },
  })
  if (!g?.level) throw new Error('This group has no course/level')
  return joinQueue({ studentId, subjectId: g.level.subjectId, levelId: g.levelId, campusId: g.campusId, classSectionId, source: 'FULL_GROUP', notes, userId })
}

/** Position of a waiting entry in its group's queue (1 = first). */
export async function queuePosition(entryId: string): Promise<number | null> {
  const e = await prisma.waitingListEntry.findUnique({ where: { id: entryId }, select: { classSectionId: true, createdAt: true, priority: true, status: true } })
  if (!e?.classSectionId || e.status !== 'WAITING') return null
  const before = await prisma.waitingListEntry.count({ where: { classSectionId: e.classSectionId, status: 'WAITING', OR: [{ priority: { gt: e.priority } }, { priority: e.priority, createdAt: { lt: e.createdAt } }] } })
  return before + 1
}

/** A seat this child is offered in the group right now: it is his, so a «full» group is not full for him. */
export async function seatKeptFor(studentId: string, classSectionId: string): Promise<boolean> {
  const now = new Date()
  const [a, b] = await Promise.all([
    prisma.waitingListEntry.count({ where: { studentId, classSectionId, status: 'WAITING', offerUntil: { gt: now } } }),
    prisma.gatherOffer.count({ where: { studentId, groupId: classSectionId, status: 'OFFERED', offerUntil: { gt: now } } }),
  ])
  return a + b > 0
}

/** A seat freed up: offer it to the queue (د6), then tell staff of that branch if someone is still waiting. Never throws. */
export async function notifySeatFreed(classSectionId: string) {
  try {
    // د6 S421: the first family in the queue gets the seat offered first (then the staff only hear about what is left)
    await (await import('@/lib/waiting/offers')).offerFreedSeats(classSectionId)
    const seats = await groupSeats(classSectionId)
    if (!seats.waiting || seats.full) return
    const g = await prisma.classSection.findUnique({ where: { id: classSectionId }, select: { className: true, sectionName: true, campusId: true } })
    if (!g) return
    const staff = await prisma.user.findMany({
      where: {
        isActive: true,
        OR: [
          { role: 'SUPER_ADMIN' },
          { role: { in: ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY'] }, OR: staffOfPlaceOptions([g.campusId]) }, // 12/12: secretaries / managers have their own profile (admin: never matched them)
        ],
      },
      select: { id: true },
    })
    if (!staff.length) return
    const label = `${g.className} ${g.sectionName}`.trim()
    await prisma.notification.createMany({
      data: staff.map((u) => ({
        userId: u.id,
        title: 'A seat is free',
        titleAr: 'فيه مكان فاضي',
        message: `${label}: ${seats.free ?? 'a'} seat(s) free, ${seats.waiting} student(s) waiting`,
        messageAr: `${label}: ${seats.free == null ? 'فيه مكان' : arCount(seats.free, AR_NOUN.place)} فاضي، وفي الانتظار ${arCount(seats.waiting, AR_NOUN.student)}`,
        type: 'GROUP_SEAT_FREE',
        relatedId: classSectionId,
      })),
    })
  } catch (err) {
    console.error('[SEAT_FREED_NOTIFY]', err)
  }
}

/** Groups of a level with a free seat (or no limit), for placing a waiting student. */
export async function availableGroups(levelId: string, opts: { campusId?: string; where?: Record<string, unknown>; excludeId?: string } = {}) {
  const activeYearId = (await getActiveAcademicYear())?.id
  const groups = await prisma.classSection.findMany({
    where: { levelId, kind: 'GROUP', isActive: true, status: 'ACTIVE', ...(opts.campusId && { campusId: opts.campusId }), ...(opts.where ?? {}), ...(opts.excludeId && { id: { not: opts.excludeId } }) },
    select: {
      id: true, className: true, sectionName: true, maxStudents: true, scheduleSlots: true, startDate: true,
      campus: { select: { id: true, name: true } },
      level: { select: { subjectId: true } },
      subjectOfferings: { select: { subjectId: true, academicYearId: true, teacherId: true, createdAt: true, teacher: { select: { firstName: true, lastName: true } } } },
      _count: { select: { enrollments: { where: { status: 'ACTIVE' } } } },
    },
  })
  return groups
    .map((g) => {
      const count = g._count.enrollments
      const free = g.maxStudents == null ? null : Math.max(0, g.maxStudents - count)
      const t = pickGroupInstructorOffering(g.subjectOfferings, g.level?.subjectId, activeYearId)?.teacher
      return {
        id: g.id,
        label: `${g.className} ${g.sectionName}`.trim(),
        campus: g.campus,
        scheduleSlots: g.scheduleSlots,
        started: !!g.startDate,
        teacher: t ? `${t.firstName} ${t.lastName}` : null,
        count,
        max: g.maxStudents,
        free,
      }
    })
    .filter((g) => g.free == null || g.free > 0)
    .sort((a, b) => (b.free ?? 999) - (a.free ?? 999))
}
