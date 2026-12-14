/**
 * «الطوابير» (docs/design-waiting-list.md §2, batch 2): every queue (level + place) with what it needs, and one queue with its
 * children in turn and the groups that have room. Read only; the doors in and out stay lib/waiting/engine.ts + offers.ts.
 */
import { prisma } from '@/lib/prisma'
import { allowsCampus, campusWhere, type Places } from '@/lib/places/rules'
import { cityOf } from '@/lib/places/egypt'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { resolvePolicy } from '@/lib/groups/policy'
import { groupSeats } from '@/lib/groups/capacity'
import { levelOffered, offeredMap } from '@/lib/delivery/catalog'
import { cairoToday } from '@/lib/dates/cairo'
import { confirmedByQueue, pollView } from './polls'
import { busyChildren } from './offers'
import { lastTalks, demandSoon } from './follow'
import { ageOut, callDue } from './follow-rules'
import { offerGroup, sourceText, TURN_ORDER } from './rules'
import { wantedTimes } from './times'
import { workshopView } from './workshop'
import { byWork, DEFAULT_WAITING, joinWith, mergeWaiting, neededFor, parseQueueKey, queueKey, queueState, stillOpen, type WaitingSettings } from './queues-rules'

const DAY = 86_400_000
const KEY = 'waiting.settings'

export const waitingSettings = async (): Promise<WaitingSettings> => mergeWaiting(await getSetting<Partial<WaitingSettings>>(KEY, DEFAULT_WAITING))
export async function saveWaitingSettings(next: Parameters<typeof mergeWaiting>[1], userId: string) {
  const v = mergeWaiting(await waitingSettings(), next)
  await setSetting(KEY, v, userId)
  return v
}

/** Open groups of these levels with their real seats (offers and unpaid seats count as taken). */
export async function openGroups(levelIds: string[], campusIds: string[]) {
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
      campus: { select: { name: true, kind: true, partnerId: true, city: true } }, subject: { select: { name: true, trackId: true } }, level: { select: { name: true } },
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
  const maybe = rows.filter((r) => callDue({ ...r, talkedAt: null }, settings.callDays, now))
  const [talked, offered] = await Promise.all([lastTalks([...new Set(maybe.map((r) => r.studentId))]), offeredMap()])
  const due = new Set(maybe.filter((r) => callDue({ ...r, talkedAt: talked.get(r.studentId) ?? null }, settings.callDays, now)))
  const confirmed = await confirmedByQueue([...map.entries()].map(([key, l]) => ({ key, campusId: l[0].campusId, subjectId: l[0].subjectId, levelId: l[0].levelId })))
  const cards = [...map.entries()].map(([key, list]) => {
    const q = list[0]
    const own = groups.filter((g) => g.campusId === q.campusId && g.levelId === q.levelId)
    const asked = new Set(list.filter((r) => r.offerUntil && r.offerUntil > now).map((r) => r.studentId))
    const children = new Set(list.map((r) => r.studentId)) // a child is counted once, also when he waits for a group AND the level
    const waiting = children.size - asked.size
    const free = freeIn(own)
    const needed = neededFor(settings, q.levelId, resolvePolicy(policies, { campusId: q.campusId, trackId: q.subject.trackId, courseId: q.subjectId, levelId: q.levelId }).minStudents)
    return {
      key, campus: { id: q.campusId, name: q.campus.name }, course: { id: q.subjectId, name: q.subject.name }, level: q.levelId ? { id: q.levelId, name: q.level?.name ?? '' } : null,
      /** said «this time suits us»; null = not asked */
      confirmed: confirmed.get(key) ?? null,
      waiting, offered: asked.size, needed, free, state: queueState({ levelId: q.levelId, waiting, needed, free }),
      /** due the monthly call, or two offers passed with no answer */
      toCall: new Set(list.filter((r) => due.has(r)).map((r) => r.studentId)).size,
      /** the course is no longer given in this place: who waits already stays, nobody new can ask for it */
      closed: !!q.levelId && !levelOffered(offered, { id: q.levelId, subjectId: q.subjectId, trackId: q.subject.trackId }, q.campusId),
      longest: Math.max(...list.map((r) => Math.floor((now.getTime() - r.createdAt.getTime()) / DAY))),
    }
  })
  const sides = cards.map((c) => {
    const p = map.get(c.key)![0].campus
    return { key: c.key, campus: c.campus, campusId: c.campus.id, levelId: c.level?.id ?? null, waiting: c.waiting, needed: c.needed, state: c.state, own: p.kind === 'MAIN' && !p.partnerId, city: cityOf(p.city) ? p.city! : settings.city }
  })
  return cards.map((c, i) => {
    const j = joinWith(sides[i], sides)
    return { ...c, /** a short queue in another branch of the same city: together they make a group */ join: j && { campus: j.campus, waiting: j.waiting } }
  }).sort(byWork)
}

/** One queue: null = no such queue, or not in this person's places. */
export async function oneQueue(places: Places, key: string) {
  const k = parseQueueKey(key)
  if (!k || !allowsCampus(places, k.campusId)) return null
  const head = (await queues(places, k.subjectId)).find((q) => q.key === key)
  if (!head) return null
  const poll = k.levelId ? await pollView({ ...k, levelId: k.levelId }) : null
  // children of the other branch that was asked too: only who said yes to a time here
  const guests = poll?.fromCampusId ? Object.entries(poll.answers).filter(([, picks]) => picks.length).map(([id]) => id) : []
  const entries = await prisma.waitingListEntry.findMany({
    where: { subjectId: k.subjectId, levelId: k.levelId, OR: [{ campusId: k.campusId }, ...(guests.length ? [{ campusId: poll!.fromCampusId!, studentId: { in: guests } }] : [])], status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER,
    select: {
      id: true, studentId: true, notes: true, source: true, priority: true, missedOffers: true, offerUntil: true, offerGroupId: true, createdAt: true, classSectionId: true, campusId: true, campus: { select: { name: true } },
      student: { select: { firstName: true, lastName: true, fullNameAr: true, registrationNumber: true, dateOfBirth: true, phoneNumber: true, guardians: { select: { id: true, phoneNumber: true } } } },
    },
  })
  const ids = [...new Set(entries.map((e) => e.studentId))]
  const today = new Date(`${cairoToday()}T00:00:00Z`)
  const [late, unpaidExit, calls, wishes, groups, named, taken, talked, settings, track, workshop, soon] = await Promise.all([
    prisma.feeInvoice.findMany({ where: { studentId: { in: ids }, status: { in: ['ISSUED', 'PARTIALLY_PAID', 'OVERDUE'] }, dueDate: { lt: today } }, distinct: ['studentId'], select: { studentId: true } }),
    prisma.studentEnrollment.findMany({ where: { studentId: { in: ids }, status: 'WITHDRAWN', withdrawalReason: { in: ['NOT_PAID', 'UNPAID_AUTO'] } }, distinct: ['studentId'], select: { studentId: true } }),
    prisma.contactLog.findMany({ where: { studentId: { in: ids }, auto: false, channel: { not: 'SYSTEM' } }, orderBy: { createdAt: 'desc' }, distinct: ['studentId'], select: { studentId: true, channel: true, createdAt: true } }),
    k.levelId ? wantedTimes(k.levelId, ids) : [],
    k.levelId ? openGroups([k.levelId], [k.campusId]) : [],
    prisma.classSection.findMany({ where: { id: { in: entries.flatMap((e) => [e.classSectionId, e.offerGroupId]).filter((x): x is string => !!x) } }, select: { id: true, className: true, sectionName: true } }),
    busyChildren(ids, k.levelId), lastTalks(ids), waitingSettings(),
    prisma.academicSubject.findUnique({ where: { id: k.subjectId }, select: { track: { select: { id: true, maxAge: true } } } }),
    k.levelId ? workshopView({ ...k, levelId: k.levelId }) : null,
    k.levelId ? demandSoon({ all: false, campusIds: [k.campusId], groupIds: [], primary: k.campusId }) : [],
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
    const wish = wishes.find((w) => w.studentId === e.studentId)
    const g = named.find((x) => x.id === (offer ? offerGroup(offer) : row.classSectionId))
    return {
      /** waits in another branch and agreed to come here */
      from: e.campusId === k.campusId ? null : e.campus.name,
      entryId: row.id, studentId: e.studentId, turn: i + 1, name: e.student.fullNameAr || `${e.student.firstName} ${e.student.lastName}`.trim(), registrationNumber: e.student.registrationNumber,
      phone: e.student.guardians[0]?.phoneNumber ?? e.student.phoneNumber ?? null,
      age: e.student.dateOfBirth ? Math.floor((now - e.student.dateOfBirth.getTime()) / (365.25 * DAY)) : null,
      daysWaiting: Math.floor((now - e.createdAt.getTime()) / DAY), first: e.priority > 0, missedOffers: Math.max(...mine.map((x) => x.missedOffers)), notes: row.notes, source: sourceText(e.source),
      offerUntil: offer?.offerUntil?.toISOString() ?? null, group: g ? { id: g.id, label: `${g.className} ${g.sectionName}`.trim() } : null,
      /** cannot get an offer now: in a group of this level, or a seat of an incomplete group is offered to him */
      busy: !offer && taken.has(e.studentId),
      /** no talk for a month, or two offers with no answer */
      callDue: mine.some((x) => callDue({ createdAt: x.createdAt, missedOffers: x.missedOffers, talkedAt: talked.get(e.studentId) ?? null }, settings.callDays, new Date(now))),
      /** older than the course while he waits (now, or within two months) */
      ageOut: ageOut(e.student.dateOfBirth, track?.track?.maxAge ?? null, new Date(now)),
      late: has(late, e.studentId), excluded: has(unpaidExit, e.studentId),
      sibling: sibling ? sibling.student.fullNameAr?.split(' ')[0] || sibling.student.firstName : null,
      lastContact: call ? { channel: call.channel, at: call.createdAt.toISOString() } : null,
      times: wish ? { days: wish.days, band: wish.band } : null,
    }
  })
  // the track a child who outgrows this one goes to
  const max = track?.track?.maxAge
  const nextTrack = max != null && children.some((c) => c.ageOut)
    ? (await prisma.track.findFirst({ where: { isActive: true, id: { not: track!.track!.id }, minAge: { lte: max + 1 }, OR: [{ maxAge: null }, { maxAge: { gt: max } }] }, orderBy: { minAge: 'desc' }, select: { name: true } }))?.name ?? null : null
  return { ...head, children, poll, workshop, nextTrack, /** finish the level before this one within a month: expected, not waiting */ soon: soon.find((d) => d.levelId === k.levelId) ?? null, groups: groups.filter((g) => g.joinable && (g.free === null || g.free > 0)) }
}
export type QueueDetail = NonNullable<Awaited<ReturnType<typeof oneQueue>>>
export type QueueCard = Awaited<ReturnType<typeof queues>>[number]

/** A partner's own queues for its portal: the same turns and numbers as the desk's, its places only, no phone numbers. */
export async function partnerQueues(partnerId: string) {
  const campusIds = (await prisma.campus.findMany({ where: { partnerId }, select: { id: true } })).map((c) => c.id)
  if (!campusIds.length) return []
  const list = await queues({ all: false, campusIds, groupIds: [], primary: null })
  const rows = await prisma.waitingListEntry.findMany({ where: { campusId: { in: campusIds }, status: 'WAITING', student: { isActive: true } }, orderBy: TURN_ORDER, select: { campusId: true, subjectId: true, levelId: true, studentId: true, student: { select: { firstName: true, lastName: true } } } })
  return list.map((q) => {
    const seen = new Set<string>()
    return {
      key: q.key, course: [q.course.name, q.level?.name].filter(Boolean).join(' — '), place: q.campus.name, count: q.waiting + q.offered, needed: q.needed,
      children: rows.filter((r) => queueKey(r.campusId, r.subjectId, r.levelId) === q.key && !seen.has(r.studentId) && seen.add(r.studentId)).map((r) => `${r.student.firstName} ${r.student.lastName ?? ''}`.trim()),
    }
  })
}

/** «شغلك النهارده»: queues with enough children for a new group. */
export const readyQueues = async (places: Places) => (await queues(places)).filter((q) => q.state === 'READY' || (q.confirmed ?? 0) >= q.needed).length
