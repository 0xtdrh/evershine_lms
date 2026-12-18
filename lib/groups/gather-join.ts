/**
 * «نستنى ونجمّع» + the families' vote on the time (owner 13/12) — server only. Pure rules: gather-join-rules.ts.
 *
 *   joinCandidates() — same level, month and place: a running group whose month ends within the longest wait, or another
 *                      group that waits too.
 *   planJoin()       — staff (secretary too) choose one. Nothing moves yet: the managers are told and can undo it.
 *   proposeTimes()   — the families of both groups tick every time that suits them (or «none suits»). Same times = no vote.
 *   answerVote()     — the family's answer; the last answer closes the vote at once.
 *   closeVote()      — the most suitable time wins, the joining group moves in, and whoever it does not suit goes where
 *                      they asked (waiting list / another group / stop). No invoice exists yet, so there is nothing to refund.
 *
 * The vote sits on the TARGET's gathering while the target waits too; when the target already runs, on the joining group's.
 */

import { joinQueue } from '@/lib/waiting/engine'
import { Prisma } from '@prisma/client'
import { prisma } from '@/lib/prisma'
import { addDays, cairoToday, cairoYmd, ymdKey } from '@/lib/dates/cairo'
import { notifyFamilies, notifyUsers, usersWithPermission } from '@/lib/notifications/events'
import { staffNames } from '@/lib/contacts/contact-log'
import { GatherError, gatherSettings, groupLabel, peopleOf, slotsText, studentsIn } from './gathering'
import { monthEndPlan } from './gathering-rules'
import { canJoin, sameTimes, voteResult, type AnswerInput, type ProposeInput, type VoteOption, type VoteSlot, type Wish } from './gather-join-rules'
import { cycleProgress } from './renewal'
import { cleanSlots, upcomingSessions } from './schedule-calendar'
import { exceptionsForGroup } from './calendar-exceptions'

const H = 3_600_000
const err = (code: string, message: string, status = 409) => new GatherError(code, message, status)
const groupSelect = { id: true, className: true, sectionName: true, campusId: true, levelId: true, currentCycleNumber: true, scheduleSlots: true, sessionMinutes: true, maxStudents: true, startDate: true, createdAt: true, status: true, cancelledAt: true, campus: { select: { name: true } } } as const
const groupOf = (id: string) => prisma.classSection.findUnique({ where: { id }, select: groupSelect })
const slotsOf = (g: { scheduleSlots: unknown }) => cleanSlots(g.scheduleSlots) as VoteSlot[]
const openOf = (groupId: string) => prisma.groupGathering.findFirst({ where: { groupId, status: 'OPEN' } })
const joinersOf = (groupId: string) => prisma.groupGathering.findMany({ where: { joinGroupId: groupId, status: 'OPEN' } })
const systemActor = () => prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, orderBy: { createdAt: 'asc' }, select: { id: true, role: true } })

/** The day the running month ends (its last session), or null when it cannot be told. */
async function monthEndDay(g: { id: string; scheduleSlots: unknown }): Promise<string | null> {
  const p = await cycleProgress(g.id)
  if (!p) return null
  if (p.remaining <= 0) return cairoToday()
  const left = upcomingSessions({ slots: cleanSlots(g.scheduleSlots), from: cairoToday(), count: p.remaining, maxDays: 90, ...(await exceptionsForGroup(g.id)) })
  return left.length === p.remaining ? left[left.length - 1].date : null
}

/** Groups this one can wait for, the soonest first. */
export async function joinCandidates(groupId: string) {
  const [a, t, s] = await Promise.all([groupOf(groupId), openOf(groupId), gatherSettings()])
  if (!a?.levelId || !t?.held || t.joinGroupId || t.voteUntil) return []
  if ((await joinersOf(groupId)).length) return [] // another group already joins this one: it stays where it is
  const seats = (await studentsIn(groupId)).length
  const lastDay = ymdKey(addDays(cairoYmd(), s.maxWaitDays))
  const rows = await prisma.classSection.findMany({
    where: { id: { not: a.id }, campusId: a.campusId, levelId: a.levelId, kind: 'GROUP', status: 'ACTIVE', isActive: true, cancelledAt: null, unnamedHeadcount: null, currentCycleNumber: { in: [a.currentCycleNumber, a.currentCycleNumber - 1] } },
    select: groupSelect, take: 60,
  })
  const out = []
  for (const g of rows) {
    const running = g.currentCycleNumber === a.currentCycleNumber - 1
    const own = running ? null : await openOf(g.id)
    if (!running && (!own?.held || own.joinGroupId || own.voteUntil)) continue
    const active = await studentsIn(g.id)
    const joined = (await Promise.all((await joinersOf(g.id)).map((j) => studentsIn(j.groupId)))).flat().length
    const leaving = running ? await prisma.renewalRequest.count({ where: { classSectionId: g.id, status: 'NO', studentId: { in: active } } }) : 0
    const ready = running ? await monthEndDay(g) : null
    if (running && (!g.startDate || !ready)) continue
    const expected = active.length - leaving + joined
    if (!canJoin({ seats, expected, max: g.maxStudents, ready, lastDay })) continue
    out.push({ id: g.id, label: groupLabel(g), ready, expected, total: expected + seats, sameTime: sameTimes(slotsOf(a), slotsOf(g)), slots: slotsOf(g) })
  }
  return out.sort((x, y) => (x.ready ?? '').localeCompare(y.ready ?? '') || y.total - x.total).slice(0, 4)
}

/** Staff: this group waits for that one. The managers are told and may undo it until the families are asked. */
export async function planJoin(user: { id: string }, groupId: string, withId: string) {
  const c = (await joinCandidates(groupId)).find((x) => x.id === withId)
  if (!c) throw err('CANNOT_JOIN', 'These two groups cannot be joined · الجروبين دول ماينفعش يتجمعوا')
  const t = (await openOf(groupId))!
  const claim = await prisma.groupGathering.updateMany({
    where: { id: t.id, status: 'OPEN', joinGroupId: null },
    data: { joinGroupId: withId, joinAt: new Date(), joinById: user.id, ...(c.ready && c.ready > t.waitUntil && { waitUntil: c.ready }), dueAt: null, escalatedAt: null },
  })
  if (!claim.count) throw err('CHANGED', 'Someone changed it just now · حد غيّرها دلوقتي')
  const a = await groupOf(groupId)
  const by = (await staffNames([user.id])).get(user.id) ?? ''
  await notifyUsers((await usersWithPermission('group_start', 'delete', t.campusId)).filter((u) => u !== user.id), 'GROUP_GATHERING_STAFF', {
    title: `${groupLabel(a)} will join ${c.label}`, message: `By ${by}. You can undo it until the families are asked about the time.`,
    titleAr: `${groupLabel(a)} هيتجمع مع ${c.label}`, messageAr: `عن طريق ${by}. تقدر ترجّعها لحد ما الأهالي يتسألوا عن الميعاد.`, relatedId: groupId,
  })
  return { ready: c.ready }
}

/** A manager, or whoever planned it, until the families are asked. */
export async function undoJoin(user: { id: string }, groupId: string, manager: boolean) {
  const t = await openOf(groupId)
  if (!t?.joinGroupId) throw err('NOT_JOINED', 'It is not joined to a group · مش متجمع مع جروب')
  if (!manager && t.joinById !== user.id) throw new GatherError('FORBIDDEN', 'Only a manager undoes it · المدير بس هو اللي يرجّعها', 403)
  if ((await ownerOf(t))?.voteUntil) throw err('VOTING', 'The families were already asked · الأهالي اتسألوا خلاص')
  await prisma.groupGathering.updateMany({ where: { id: t.id, status: 'OPEN' }, data: { joinGroupId: null, joinAt: null, joinById: null } })
  return { undone: true }
}

/** Monthly move: whoever waits for this group now waits for its new month (null = it has no next month here). */
export async function followJoin(oldId: string, newId: string | null, onlyId?: string) {
  const rows = (await joinersOf(oldId)).filter((t) => !onlyId || t.id === onlyId)
  if (!rows.length) return
  const next = newId ? await groupOf(newId) : null
  for (const t of rows) {
    const a = await groupOf(t.groupId)
    const ok = !!next && next.levelId === a?.levelId && next.currentCycleNumber === a?.currentCycleNumber
    await prisma.groupGathering.update({ where: { id: t.id }, data: ok ? { joinGroupId: newId, joinAt: new Date() } : { joinGroupId: null, joinAt: null, joinById: null, voteUntil: null, voteClosedAt: null, options: Prisma.DbNull, chosen: null } })
    await notifyUsers(await usersWithPermission('group_gathering', 'update', t.campusId), 'GROUP_GATHERING_STAFF', ok
      ? { title: `${groupLabel(a)}: ask the families about the time`, message: `${groupLabel(next)} is ready to join.`, titleAr: `${groupLabel(a)}: اسأل الأهالي عن الميعاد`, messageAr: `${groupLabel(next)} جاهز للتجميع.`, relatedId: t.groupId }
      : { title: `${groupLabel(a)}: the group it waited for did not continue`, message: 'Choose another solution.', titleAr: `${groupLabel(a)}: الجروب اللي مستنيينه ماكمّلش`, messageAr: 'اختار حل تاني.', relatedId: t.groupId })
  }
}

type Gathering = NonNullable<Awaited<ReturnType<typeof openOf>>>

/** Where the vote of this joining group lives. */
async function ownerOf(t: Gathering): Promise<Gathering | null> {
  if (!t.joinGroupId) return t
  const target = await openOf(t.joinGroupId)
  return target?.held ? target : t
}

/** Why the group's instructor / rooms cannot take these times (the groups being joined do not block themselves). */
async function timeProblem(target: NonNullable<Awaited<ReturnType<typeof groupOf>>>, slots: VoteSlot[], joining: string[], ownRooms: boolean): Promise<string | null> {
  const offer = await prisma.subjectOffering.findFirst({ where: { classSectionId: target.id, teacherId: { not: null } }, select: { teacherId: true }, orderBy: { createdAt: 'desc' } })
  if (offer?.teacherId) {
    const [{ teacherHours, teacherSlots, groupTeachSlots, travelPairs }, { teachProblem }, { getRoomsSettings }] = await Promise.all([import('@/lib/teachers/availability'), import('@/lib/teachers/work-hours'), import('@/lib/rooms/engine')])
    const others = (await teacherSlots(offer.teacherId, target.id)).filter((s) => !joining.includes(s.groupId))
    if (teachProblem(await teacherHours(offer.teacherId), groupTeachSlots(target, slots), others, (await getRoomsSettings()).sessionMinutes, await travelPairs())) return 'The instructor is not free then · المدرب مش فاضي في الميعاد ده'
  }
  if (ownRooms) return null // the joining group already holds its rooms at its own time
  return (await import('@/lib/rooms/engine')).checkGroupSlots({ id: target.id, campusId: target.campusId, maxStudents: target.maxStudents, minutes: target.sessionMinutes }, slots)
}

/** The times staff may send, each with the reason it cannot be used. */
async function optionsFor(target: NonNullable<Awaited<ReturnType<typeof groupOf>>>, held: boolean, joining: NonNullable<Awaited<ReturnType<typeof groupOf>>>[], extra?: VoteSlot[] | null) {
  const out: (VoteOption & { problem: string | null })[] = [{ id: 'T', slots: slotsOf(target), problem: null }]
  if (!held) return out // a group that runs keeps its time
  const ids = joining.map((j) => j.id)
  const j = joining[0]
  if (j && slotsOf(j).length && !sameTimes(slotsOf(j), slotsOf(target))) out.push({ id: 'J', slots: slotsOf(j), problem: await timeProblem(target, slotsOf(j), ids, true) })
  if (extra?.length && !out.some((o) => sameTimes(o.slots, extra))) out.push({ id: 'X', slots: extra, problem: await timeProblem(target, extra, ids, false) })
  return out
}

/** Is the group it waits for there already (its next month was made, or it waits too)? */
const targetReady = (a: { currentCycleNumber: number }, target: { currentCycleNumber: number; status: string; cancelledAt: Date | null } | null) =>
  !!target && target.status === 'ACTIVE' && !target.cancelledAt && target.currentCycleNumber === a.currentCycleNumber

/** Sends the times to the families of both groups. Same times = nothing to ask, they are joined at once. */
export async function proposeTimes(groupId: string, i: ProposeInput = {}) {
  const t = await openOf(groupId)
  if (!t?.joinGroupId) throw err('NOT_JOINED', 'Choose the group to join first · اختار الجروب اللي هيتجمع معاه الأول')
  const [a, target] = await Promise.all([groupOf(groupId), groupOf(t.joinGroupId)])
  if (!a || !target || !targetReady(a, target)) throw err('NOT_READY', 'The other group has not finished its month yet · الجروب التاني لسه ماخلصش شهره')
  const owner = (await ownerOf(t))!
  if (owner.voteUntil) throw err('VOTING', 'The families were already asked · الأهالي اتسألوا خلاص')
  const held = owner.groupId === target.id
  const joining = held ? (await Promise.all((await joinersOf(target.id)).map((j) => groupOf(j.groupId)))).filter((x): x is NonNullable<typeof x> => !!x) : [a]
  if (i.extra?.length && slotsOf(target).length && i.extra.length !== slotsOf(target).length) throw err('SAME_DAYS', 'Another time has the same number of sessions a week · الميعاد التالت لازم يكون بنفس عدد الحصص في الأسبوع', 400)
  const all = await optionsFor(target, held, joining, i.extra)
  const bad = all.find((o) => o.id === 'X' && o.problem)
  if (bad) throw err('TIME_PROBLEM', bad.problem!)
  const options = all.filter((o) => !o.problem && !(i.drop ?? []).includes(o.id)).map(({ id, slots }) => ({ id, slots }))
  if (!options.length) throw err('NO_TIMES', 'Choose at least one time · اختار ميعاد واحد على الأقل')
  const s = await gatherSettings()
  const voteUntil = new Date(Date.now() + s.offerHours * H)
  const claim = await prisma.groupGathering.updateMany({
    where: { id: owner.id, status: 'OPEN', voteUntil: null },
    data: { options: options as unknown as Prisma.InputJsonValue, voteUntil, waitUntil: ymdKey(addDays(cairoYmd(voteUntil), 1)) > owner.waitUntil ? ymdKey(addDays(cairoYmd(voteUntil), 1)) : owner.waitUntil, dueAt: null, escalatedAt: null },
  })
  if (!claim.count) throw err('VOTING', 'The families were already asked · الأهالي اتسألوا خلاص')
  const unchanged = options.length === 1 && joining.every((j) => sameTimes(slotsOf(j), options[0].slots)) && sameTimes(slotsOf(target), options[0].slots)
  if (unchanged) { await closeVote(owner.id); return { asked: 0, joined: true } }
  const voters = await votersOf(owner)
  const when = (ar: boolean) => voteUntil.toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  await notifyFamilies(voters, 'GROUP_GATHERING', (st) => ({
    title: `Which times suit ${st.firstName}?`, message: `We found a group to complete yours. Tick every time that suits, until ${when(false)}. No answer = any of them suits.`,
    titleAr: `أنهي ميعاد يناسب ${st.firstName}؟`, messageAr: `لقينا جروب يكمّل جروبكم. علّم على كل المواعيد المناسبة لحد ${when(true)}. لو ماردّيتش يبقى أي ميعاد مناسب.`, relatedId: groupId,
  }))
  return { asked: voters.length, joined: false }
}

/** Everyone the vote is about: the owner's students + the students of the groups that join it. */
async function votersOf(owner: { groupId: string }) {
  const groups = [owner.groupId, ...(await joinersOf(owner.groupId)).map((j) => j.groupId)]
  return (await Promise.all(groups.map(studentsIn))).flat()
}

/** `students` = the children this person may answer for (null = staff on the phone). */
export async function answerVote(i: AnswerInput & { userId: string; students: string[] | null }) {
  const t = await prisma.groupGathering.findUnique({ where: { id: i.gatheringId } })
  if (!t || (i.students && !i.students.includes(i.studentId))) throw err('NOT_FOUND', 'Not found · مش موجود', 404)
  if (t.status !== 'OPEN' || !t.voteUntil || t.voteClosedAt || t.voteUntil <= new Date()) throw err('VOTE_ENDED', 'The time to answer has ended · وقت الرد خلص')
  const voters = await votersOf(t)
  if (!voters.includes(i.studentId)) throw err('NOT_FOUND', 'Not found · مش موجود', 404)
  const options = (t.options ?? []) as unknown as VoteOption[]
  const picks = i.picks.filter((p) => options.some((o) => o.id === p))
  if (!i.wish && !picks.length) throw err('PICK', 'Choose the times that suit · اختار المواعيد المناسبة', 400)
  if (i.wish === 'OTHER' && !(await otherGroups(t.groupId)).some((g) => g.id === i.toGroupId)) throw err('GROUP_FULL', 'This group has no free seat now · الجروب ده مفيهوش مكان دلوقتي')
  const data = { picks: i.wish ? [] : picks, wish: i.wish ?? null, toGroupId: i.wish === 'OTHER' ? i.toGroupId! : null, note: i.note || null, answeredAt: new Date(), answeredById: i.userId }
  await prisma.gatherAnswer.upsert({ where: { gatheringId_studentId: { gatheringId: t.id, studentId: i.studentId } }, create: { gatheringId: t.id, studentId: i.studentId, ...data }, update: data })
  const answered = await prisma.gatherAnswer.count({ where: { gatheringId: t.id, studentId: { in: voters } } })
  if (answered >= voters.length) await closeVote(t.id)
  return { answered, voters: voters.length }
}

/** Another group of the level with a free seat, for «none of these times suits». */
async function otherGroups(groupId: string) {
  const g = await groupOf(groupId)
  if (!g?.levelId) return []
  const t = await openOf(groupId)
  const skip = new Set([groupId, t?.joinGroupId, ...(await joinersOf(groupId)).map((j) => j.groupId)])
  const { availableGroups } = await import('./capacity')
  const { isHeld } = await import('./gathering')
  const out = []
  for (const c of await availableGroups(g.levelId, { campusId: g.campusId, where: { currentCycleNumber: g.currentCycleNumber, cancelledAt: null } })) {
    if (skip.has(c.id) || (await isHeld(c.id))) continue
    out.push({ id: c.id, label: c.label, slots: cleanSlots(c.scheduleSlots) })
  }
  return out.slice(0, 5)
}

/** Ends the vote once and joins the groups at the time that suits the most families. */
export async function closeVote(gatheringId: string): Promise<boolean> {
  const t = await prisma.groupGathering.findUnique({ where: { id: gatheringId } })
  if (!t || t.status !== 'OPEN' || !t.voteUntil || t.voteClosedAt) return false
  const options = (t.options ?? []) as unknown as VoteOption[]
  const [voters, answers, actor] = await Promise.all([votersOf(t), prisma.gatherAnswer.findMany({ where: { gatheringId } }), systemActor()])
  if (!actor) return false
  const r = voteResult(options, voters, answers as never)
  const claim = await prisma.groupGathering.updateMany({ where: { id: t.id, status: 'OPEN', voteClosedAt: null }, data: { voteClosedAt: new Date(), chosen: r.chosen } })
  if (!claim.count) return false
  const targetId = t.joinGroupId ?? t.groupId
  const target = (await groupOf(targetId))!
  const joiners = t.joinGroupId ? [t] : await joinersOf(t.groupId)
  const slots = options.find((o) => o.id === r.chosen)?.slots ?? slotsOf(target)
  if (r.chosen && r.chosen !== 'T') await prisma.classSection.update({ where: { id: targetId }, data: { scheduleSlots: slots as unknown as Prisma.InputJsonValue } })

  const answerOf = new Map(answers.map((a) => [a.studentId, a]))
  const leaving = new Map(r.out.map((o) => [o.studentId, o.wish]))
  const choice = (studentId: string) => {
    const wish = leaving.get(studentId)
    if (!wish) return { studentId, action: 'MOVE' as const, toGroupId: targetId }
    if (wish === 'OTHER') return { studentId, action: 'MOVE' as const, toGroupId: answerOf.get(studentId)?.toGroupId ?? null }
    return { studentId, action: wish === 'STOP' ? 'LEAVE' as const : 'WAIT' as const }
  }
  // 1. the families of the target whom the time does not suit leave it first, so the count below is the real one
  if (!t.joinGroupId) for (const s of await studentsIn(targetId)) if (leaving.has(s)) await leaveSeat(s, target, leaving.get(s)!, answerOf.get(s)?.toGroupId ?? null, answerOf.get(s)?.note ?? null, actor.id)
  // 2. the joining group(s) move in (their own group is closed with the normal steps)
  const { cancelGroup, checkReady } = await import('./start')
  for (const j of joiners) {
    try {
      const ids = await studentsIn(j.groupId)
      await cancelGroup(actor, j.groupId, `Joined with ${groupLabel(target)} · اتجمع مع ${groupLabel(target)}`, ids.map(choice), { joinedTo: targetId })
    } catch (e) {
      // it could not move (it started or was cancelled meanwhile): it stays as it is and the staff choose again
      console.error('[GATHER_JOIN]', j.groupId, e)
      await followJoin(targetId, null, j.id)
    }
  }
  // 3. the final time
  const now = await studentsIn(targetId)
  await notifyFamilies(now.filter((s) => voters.includes(s)), 'GROUP_GATHERING', (st) => ({
    title: `${st.firstName}'s time: ${slotsText(slots, false)}`, message: `${groupLabel(target)}. It is the time that suits the most families.`,
    titleAr: `ميعاد ${st.firstName}: ${slotsText(slots, true)}`, messageAr: `${groupLabel(target)}. ده الميعاد اللي ناسب أكبر عدد من الأهالي.`, relatedId: targetId,
  }))
  if (r.out.length) {
    const names = (await prisma.student.findMany({ where: { id: { in: r.out.map((o) => o.studentId) } }, select: { firstName: true, lastName: true } })).map((s) => `${s.firstName} ${s.lastName}`).join('، ')
    await notifyUsers(await usersWithPermission('group_gathering', 'update', t.campusId), 'GROUP_GATHERING_STAFF', {
      title: `${groupLabel(target)}: the time does not suit ${r.out.length}`, message: `Call them: ${names}.`, titleAr: `${groupLabel(target)}: الميعاد ماناسبش ${r.out.length}`, messageAr: `كلّمهم: ${names}.`, relatedId: targetId,
    })
  }
  // 4. complete → invoices; one short → it runs while the seat is filled; more → it keeps waiting and filling
  await checkReady(targetId)
  const left = await openOf(targetId)
  if (left?.held) {
    const { fillGathering, runWhileFilling } = await import('./gathering')
    const s = await gatherSettings()
    if (monthEndPlan({ on: true, min: left.minStudents, count: now.length, runIfMissing: s.runIfMissing }) === 'RUN') await runWhileFilling(targetId)
    else await fillGathering(targetId)
  }
  return true
}

/** A student of the target leaves it because the new time does not suit (nothing was invoiced while it waited). */
async function leaveSeat(studentId: string, g: NonNullable<Awaited<ReturnType<typeof groupOf>>>, wish: Wish, toGroupId: string | null, note: string | null, actorId: string) {
  await prisma.studentEnrollment.updateMany({ where: { studentId, classSectionId: g.id, status: { in: ['ACTIVE', 'AWAITING_PAYMENT'] } }, data: { status: 'WITHDRAWN', withdrawalReason: 'TIME_CHANGED' } })
  const tell = (en: string, ar: string) => notifyFamilies([studentId], 'GROUP_GATHERING', (st) => ({
    title: `${st.firstName}: ${en}`, message: `The new time of ${groupLabel(g)} did not suit you.`, titleAr: `${st.firstName}: ${ar}`, messageAr: `الميعاد الجديد لـ ${groupLabel(g)} مكانش مناسب ليكم.`, relatedId: g.id,
  }))
  if (wish === 'STOP') { await tell('left the group', 'خرج من الجروب'); return }
  if (wish === 'OTHER' && toGroupId) {
    const { groupSeats, withSeatLock } = await import('./capacity')
    const placed = await withSeatLock(toGroupId, async () => {
      // hunt 18/12: the answer may be days old — the chosen group must still run
      const to = await prisma.classSection.findUnique({ where: { id: toGroupId }, select: { status: true, isActive: true, cancelledAt: true } })
      if (!to || to.status !== 'ACTIVE' || !to.isActive || to.cancelledAt) return false
      if ((await groupSeats(toGroupId)).full) return false
      const { seatStudent } = await import('./gathering')
      await seatStudent(studentId, toGroupId)
      return true
    })
    if (placed) {
      await (await import('./generate-invoices')).generateMissingCycleInvoices(toGroupId, actorId, studentId)
      await (await import('./entry')).holdUntilPaid(studentId, toGroupId, { tellFamily: false }).catch(() => false)
      await (await import('./start')).checkReady(toGroupId)
      const to = groupLabel(await groupOf(toGroupId))
      await tell(`moved to ${to}`, `اتنقل لـ ${to}`)
      return
    }
  }
  const level = await prisma.level.findUnique({ where: { id: g.levelId! }, select: { subjectId: true } })
  if (level) await joinQueue({ studentId, subjectId: level.subjectId, levelId: g.levelId, campusId: g.campusId, source: 'TIME_CHANGED', notes: note, userId: actorId })
  await tell('on the waiting list, we call you when a suitable time opens', 'في قايمة الانتظار، وهنكلّمكم أول ما ميعاد مناسب يفتح')
}

/** Daily + throttled: ended votes are counted; a pair that is ready for a day with nobody asking is asked by itself. */
export async function joinSweep(now = new Date()) {
  const out = { closed: 0, asked: 0 }
  for (const t of await prisma.groupGathering.findMany({ where: { status: 'OPEN', voteClosedAt: null, voteUntil: { lte: now } }, select: { id: true }, take: 100 })) {
    if (await closeVote(t.id).catch((e) => { console.error('[GATHER_VOTE]', t.id, e); return false })) out.closed++
  }
  for (const t of await prisma.groupGathering.findMany({ where: { status: 'OPEN', joinGroupId: { not: null }, voteUntil: null, joinAt: { lte: new Date(now.getTime() - 24 * H) } }, take: 100 })) {
    const [a, target, owner] = await Promise.all([groupOf(t.groupId), groupOf(t.joinGroupId!), ownerOf(t)])
    if (!a || !targetReady(a, target) || owner?.voteUntil) continue
    await proposeTimes(t.groupId).then(() => { out.asked++ }).catch((e) => console.error('[GATHER_PROPOSE]', t.groupId, e))
  }
  return out
}

// ── for the screens ──────────────────────────────────────────────────────────

/** The «wait and join» part of one row of «incomplete groups». */
export async function joinView(groupId: string) {
  const t = await openOf(groupId)
  if (!t?.held) return null
  const joiners = await joinersOf(groupId)
  const owner = await ownerOf(t)
  const target = t.joinGroupId ? await groupOf(t.joinGroupId) : null
  const voting = !!owner?.voteUntil && !owner.voteClosedAt && !!t.joinGroupId // shown once, on the card of the group that joins
  const a = (await groupOf(groupId))!
  const base = { withLabel: target ? groupLabel(target) : null, joiners: await Promise.all(joiners.map(async (j) => groupLabel(await groupOf(j.groupId)))), plannedById: t.joinById }
  if (voting) {
    const voters = await votersOf(owner!)
    const answers = await prisma.gatherAnswer.findMany({ where: { gatheringId: owner!.id, studentId: { in: voters } } })
    const options = (owner!.options ?? []) as unknown as VoteOption[]
    return {
      ...base, state: 'VOTING' as const, gatheringId: owner!.id, until: owner!.voteUntil!.toISOString(),
      options: options.map((o) => ({ ...o, yes: answers.filter((x) => (x.picks as string[]).includes(o.id)).length })),
      silent: await peopleOf(voters.filter((v) => !answers.some((x) => x.studentId === v))), others: await otherGroups(owner!.groupId), voters: voters.length, none: answers.filter((x) => x.wish).length,
    }
  }
  if (!t.joinGroupId) return joiners.length ? { ...base, state: 'TARGET' as const } : null
  if (!targetReady(a, target)) return { ...base, state: 'PLANNED' as const, ready: target ? await monthEndDay(target) : null }
  return { ...base, state: 'READY' as const, held: owner!.groupId === target!.id, options: await optionsFor(target!, owner!.groupId === target!.id, [a]) }
}

/** The parent home: «which times suit?» for the children of these open votes. */
export async function familyVotes(studentIds: string[]) {
  const open = await prisma.groupGathering.findMany({ where: { status: 'OPEN', voteClosedAt: null, voteUntil: { gt: new Date() } }, take: 200 })
  const out = []
  for (const t of open) {
    const mine = (await votersOf(t)).filter((s) => studentIds.includes(s))
    if (!mine.length) continue
    const [answers, kids, others, g] = await Promise.all([
      prisma.gatherAnswer.findMany({ where: { gatheringId: t.id, studentId: { in: mine } } }),
      prisma.student.findMany({ where: { id: { in: mine } }, select: { id: true, firstName: true } }), otherGroups(t.groupId), groupOf(t.joinGroupId ?? t.groupId),
    ])
    for (const studentId of mine) {
      const a = answers.find((x) => x.studentId === studentId)
      out.push({ gatheringId: t.id, studentId, child: kids.find((k) => k.id === studentId)?.firstName ?? '', group: groupLabel(g), until: t.voteUntil!.toISOString(), options: (t.options ?? []) as unknown as VoteOption[], others, answer: a ? { picks: a.picks as string[], wish: a.wish } : null })
    }
  }
  return out
}

/** Report: how many incomplete groups were saved since a day, and by which solution. */
export async function gatheringReport(campusIds: string[] | null, from: string) {
  const rows = await prisma.groupGathering.findMany({ where: { createdAt: { gte: new Date(`${from}T00:00:00Z`) }, ...(campusIds && { campusId: { in: campusIds } }) }, select: { status: true, outcome: true, startCount: true } })
  const n = (...o: string[]) => rows.filter((r) => r.outcome && o.includes(r.outcome)).length
  const saved = rows.filter((r) => r.outcome && r.outcome !== 'CANCELLED')
  return { from, total: rows.length, open: rows.filter((r) => r.status === 'OPEN').length, filled: n('FILLED'), joined: n('COMBINED', 'MERGED'), started: n('STARTED_ANYWAY'), cancelled: n('CANCELLED'), savedStudents: saved.reduce((s, r) => s + r.startCount, 0) }
}
