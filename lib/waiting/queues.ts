/**
 * «الطوابير» (docs/design-waiting-list.md §2, batch 2): every queue (level + place) with what it needs, and one queue with its
 * children in turn and the groups that have room. Read only; the doors in and out stay lib/waiting/engine.ts + offers.ts.
 */
import { prisma } from '@/lib/prisma'
import { allowsCampus, campusWhere, type Places } from '@/lib/places/rules'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { resolvePolicy } from '@/lib/groups/policy'
import { groupSeats } from '@/lib/groups/capacity'
import { cairoToday } from '@/lib/dates/cairo'
import { confirmedByQueue, pollView } from './polls'
import { sourceText, TURN_ORDER } from './rules'
import { byWork, DEFAULT_WAITING, mergeWaiting, neededFor, parseQueueKey, queueKey, queueState, stillOpen, type WaitingSettings } from './queues-rules'

const DAY = 86_400_000
const KEY = 'waiting.settings'

export const waitingSettings = async (): Promise<WaitingSettings> => mergeWaiting(await getSetting<Partial<WaitingSettings>>(KEY, DEFAULT_WAITING))
export async function saveWaitingSettings(next: Parameters<typeof mergeWaiting>[1], userId: string) {
  const v = mergeWaiting(await waitingSettings(), next)
  await setSetting(KEY, v, userId)
  return v
}

/** Open groups of these levels with their real seats (offers and unpaid seats count as taken). */
async function openGroups(levelIds: string[], campusIds: string[]) {
  if (!levelIds.length) return []
  const rows = await prisma.classSection.findMany({
    where: { levelId: { in: levelIds }, campusId: { in: campusIds }, kind: 'GROUP', status: 'ACTIVE', isActive: true, cancelledAt: null },
    select: { id: true, className: true, sectionName: true, campusId: true, levelId: true, currentCycleNumber: true, startDate: true, scheduleSlots: true },
    orderBy: { createdAt: 'asc' }, take: 500,
  })
  const now = new Date()
  return Promise.all(rows.map(async (g) => {
    const s = await groupSeats(g.id)
    return {
      id: g.id, label: `${g.className} ${g.sectionName}`.trim(), campusId: g.campusId, levelId: g.levelId, scheduleSlots: g.scheduleSlots, count: s.count, max: s.max, free: s.free, joinable: stillOpen({ cycle: g.currentCycleNumber, startDate: g.startDate }, now),
    }
  }))
}
type OpenGroup = Awaited<ReturnType<typeof openGroups>>[number]
const freeIn = (groups: OpenGroup[]) => {
  const g = groups.filter((x) => x.joinable)
  return g.some((x) => x.free === null) ? null : g.reduce((n, x) => n + (x.free ?? 0), 0)
}

export async function queues(places: Places, subjectId?: string) {
  const now = new Date()
  const rows = await prisma.waitingListEntry.findMany({
    where: { status: 'WAITING', student: { isActive: true }, ...(subjectId && { subjectId }), ...campusWhere(places) },
    select: {
      studentId: true, campusId: true, subjectId: true, levelId: true, createdAt: true, offerUntil: true, missedOffers: true,
      campus: { select: { name: true } }, subject: { select: { name: true, trackId: true } }, level: { select: { name: true } },
    },
  })
  const map = new Map<string, typeof rows>()
  for (const r of rows) {
    const k = queueKey(r.campusId, r.subjectId, r.levelId)
    const list = map.get(k)
    if (list) list.push(r); else map.set(k, [r])
  }
  const [settings, policies, groups] = await Promise.all([
    waitingSettings(),
    prisma.groupPolicy.findMany(),
    openGroups([...new Set(rows.map((r) => r.levelId).filter((x): x is string => !!x))], [...new Set(rows.map((r) => r.campusId))]),
  ])
  const confirmed = await confirmedByQueue([...map.entries()].map(([key, l]) => ({ key, campusId: l[0].campusId, subjectId: l[0].subjectId, levelId: l[0].levelId, students: l.map((r) => r.studentId) })))
  return [...map.entries()].map(([key, list]) => {
    const q = list[0]
    const own = groups.filter((g) => g.campusId === q.campusId && g.levelId === q.levelId)
    const offered = new Set(list.filter((r) => r.offerUntil && r.offerUntil > now).map((r) => r.studentId))
    const children = new Set(list.map((r) => r.studentId)) // a child is counted once, also when he waits for a group AND the level
    const waiting = children.size - offered.size
    const free = freeIn(own)
    const needed = neededFor(settings, q.levelId, resolvePolicy(policies, { campusId: q.campusId, trackId: q.subject.trackId, courseId: q.subjectId, levelId: q.levelId }).minStudents)
    return {
      key, campus: { id: q.campusId, name: q.campus.name }, course: { id: q.subjectId, name: q.subject.name }, level: q.levelId ? { id: q.levelId, name: q.level?.name ?? '' } : null,
      /** said «this time suits us»; null = not asked */
      confirmed: confirmed.get(key) ?? null,
      waiting, offered: offered.size, needed, free, state: queueState({ levelId: q.levelId, waiting, needed, free }),
      toCall: new Set(list.filter((r) => r.missedOffers >= 2).map((r) => r.studentId)).size,
      longest: Math.max(...list.map((r) => Math.floor((now.getTime() - r.createdAt.getTime()) / DAY))),
    }
  }).sort(byWork)
}

/** One queue: null = no such queue, or not in this person's places. */
export async function oneQueue(places: Places, key: string) {
  const k = parseQueueKey(key)
  if (!k || !allowsCampus(places, k.campusId)) return null
  const head = (await queues(places, k.subjectId)).find((q) => q.key === key)
  if (!head) return null
  const entries = await prisma.waitingListEntry.findMany({
    where: { ...k, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER,
    select: {
      id: true, studentId: true, notes: true, source: true, priority: true, missedOffers: true, offerUntil: true, createdAt: true, classSectionId: true,
      student: { select: { firstName: true, lastName: true, fullNameAr: true, registrationNumber: true, dateOfBirth: true, phoneNumber: true, guardians: { select: { id: true, phoneNumber: true } } } },
    },
  })
  const ids = [...new Set(entries.map((e) => e.studentId))]
  const today = new Date(`${cairoToday()}T00:00:00Z`)
  const [late, unpaidExit, calls, wishes, groups, named] = await Promise.all([
    prisma.feeInvoice.findMany({ where: { studentId: { in: ids }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: today } }, distinct: ['studentId'], select: { studentId: true } }),
    prisma.studentEnrollment.findMany({ where: { studentId: { in: ids }, status: 'WITHDRAWN', withdrawalReason: { in: ['NOT_PAID', 'UNPAID_AUTO'] } }, distinct: ['studentId'], select: { studentId: true } }),
    prisma.contactLog.findMany({ where: { studentId: { in: ids }, auto: false, channel: { not: 'SYSTEM' } }, orderBy: { createdAt: 'desc' }, distinct: ['studentId'], select: { studentId: true, channel: true, createdAt: true } }),
    k.levelId ? prisma.scheduleWish.findMany({ where: { levelId: k.levelId, status: 'OPEN', personKey: { in: ids.map((i) => `s:${i}`) } }, select: { personKey: true, days: true, band: true } }) : [],
    k.levelId ? openGroups([k.levelId], [k.campusId]) : [],
    prisma.classSection.findMany({ where: { id: { in: entries.map((e) => e.classSectionId).filter((x): x is string => !!x) } }, select: { id: true, className: true, sectionName: true } }),
  ])
  const has = (l: { studentId: string | null }[], id: string) => l.some((x) => x.studentId === id)
  const now = Date.now()
  const seen = new Set<string>()
  const children = entries.filter((e) => !seen.has(e.studentId) && seen.add(e.studentId)).map((e, i) => {
    const mine = entries.filter((x) => x.studentId === e.studentId)
    const offer = mine.find((x) => x.offerUntil && x.offerUntil.getTime() > now)
    const row = offer ?? e
    const parents = new Set(e.student.guardians.map((g) => g.id))
    const sibling = entries.find((x) => x.studentId !== e.studentId && x.student.guardians.some((g) => parents.has(g.id)))
    const call = calls.find((c) => c.studentId === e.studentId)
    const wish = wishes.find((w) => w.personKey === `s:${e.studentId}`)
    const g = named.find((x) => x.id === row.classSectionId)
    return {
      entryId: row.id, studentId: e.studentId, turn: i + 1, name: e.student.fullNameAr || `${e.student.firstName} ${e.student.lastName}`.trim(), registrationNumber: e.student.registrationNumber,
      phone: e.student.guardians[0]?.phoneNumber ?? e.student.phoneNumber ?? null,
      age: e.student.dateOfBirth ? Math.floor((now - e.student.dateOfBirth.getTime()) / (365.25 * DAY)) : null,
      daysWaiting: Math.floor((now - e.createdAt.getTime()) / DAY), first: e.priority > 0, missedOffers: Math.max(...mine.map((x) => x.missedOffers)), notes: row.notes, source: sourceText(e.source),
      offerUntil: offer?.offerUntil?.toISOString() ?? null, group: g ? { id: g.id, label: `${g.className} ${g.sectionName}`.trim() } : null,
      late: has(late, e.studentId), excluded: has(unpaidExit, e.studentId),
      sibling: sibling ? sibling.student.fullNameAr?.split(' ')[0] || sibling.student.firstName : null,
      lastContact: call ? { channel: call.channel, at: call.createdAt.toISOString() } : null,
      times: wish ? { days: wish.days as number[], band: wish.band } : null,
    }
  })
  const poll = k.levelId ? await pollView({ ...k, levelId: k.levelId }, ids) : null
  return { ...head, children, poll, groups: groups.filter((g) => g.joinable && (g.free === null || g.free > 0)) }
}
export type QueueDetail = NonNullable<Awaited<ReturnType<typeof oneQueue>>>
export type QueueCard = Awaited<ReturnType<typeof queues>>[number]

/** «شغلك النهارده»: queues with enough children for a new group. */
export const readyQueues = async (places: Places) => (await queues(places)).filter((q) => q.state === 'READY').length
