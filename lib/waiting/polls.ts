/**
 * «جاهزين تبدأوا؟» (docs/design-waiting-list.md, batch 2 piece 2) — server. Pure rules: times-rules.ts.
 * ask: one open question per queue; every child who waits there (also who joins later) may answer, the desk writes the
 * answer of a family without an account. Nobody loses his place by any answer, and nothing is opened by itself.
 */
import { prisma } from '@/lib/prisma'
import { allowsCampus, loadPlaces, type Who } from '@/lib/places/server'
import { compactSlots } from '@/lib/groups/slot-text'
import { WaitingError } from './offers'
import { queueOf, waitingIn, type Queue } from './times'
import { POLL_IDS, pollResult, type AskInput, type PollOption, type TimeSlot } from './times-rules'

const EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const AR = ['الأحد', 'الاتنين', 'التلات', 'الأربع', 'الخميس', 'الجمعة', 'السبت']
export const timesIn = (slots: TimeSlot[], ar: boolean) => compactSlots(slots, (i) => (ar ? AR : EN)[i], ar)
const siteUrl = () => (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')

// ── the question ─────────────────────────────────────────────────────────────

/** The open question a child of this queue may answer: his own branch, or the branch that asked his queue too. */
const openPoll = ({ campusId, ...q }: Queue) => prisma.waitingPoll.findFirst({ where: { ...q, OR: [{ campusId }, { fromCampusId: campusId }], status: 'OPEN', until: { gt: new Date() } }, orderBy: { createdAt: 'desc' } })
const optionsOf = (p: { options: unknown }) => (Array.isArray(p.options) ? p.options : []) as PollOption[]

/** Asks every family of the queue. A new question replaces the open one (its answers belong to other times). */
export async function askReady(user: Who, i: AskInput) {
  const q = await queueOf(user, i.key)
  let from: string | null = null
  if (i.join) {
    const { queues } = await import('./queues')
    from = (await queues(await loadPlaces(user), q.subjectId)).find((x) => x.key === i.key)?.join?.campus.id ?? null
    if (!from) throw new WaitingError('NO_JOIN', 'These two queues cannot be joined now · الطابورين دول ماينفعش يتضموا دلوقتي', 409)
  }
  const [own, ids] = await Promise.all([waitingIn(q), waitingIn(q, from)])
  if (!ids.length) throw new WaitingError('EMPTY', 'Nobody is waiting here · مفيش حد مستني هنا', 409)
  const options = i.options.map((slots, n): PollOption => ({ id: POLL_IDS[n], slots }))
  if (new Set(options.map((o) => timesIn(o.slots, false))).size !== options.length) throw new WaitingError('SAME_TIME', 'Two of the times are the same · فيه ميعادين زي بعض', 400)
  const until = new Date(Date.now() + i.hours * 3_600_000)
  const poll = await prisma.$transaction(async (tx) => {
    await tx.waitingPoll.updateMany({ where: { ...q, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: new Date() } })
    return tx.waitingPoll.create({ data: { ...q, fromCampusId: from, options: options as never, until, createdById: user.id } })
  })
  const level = await prisma.level.findUnique({ where: { id: q.levelId }, select: { name: true, subject: { select: { name: true } } } })
  const course = `${level?.subject.name ?? ''} ${level?.name ?? ''}`.trim()
  const link = `${siteUrl()}/dashboard/parent-home`
  const text = (ar: boolean) => options.map((o) => timesIn(o.slots, ar)).join(ar ? ' أو ' : ' or ')
  const { notifyFamilies } = await import('@/lib/notifications/events')
  const tell = (list: string[], place: string | null) => (list.length ? notifyFamilies(list, 'WAITING_POLL', (s) => ({
    title: `A new ${course} group: does the time suit ${s.firstName}?`, message: `${place ? `In ${place}, not your branch: ` : ''}${text(false)}. Answer on your home page: ${link}`,
    titleAr: `جروب جديد ${course}: الميعاد يناسب ${s.firstName}؟`, messageAr: `${place ? `في ${place}، مش في فرعكم: ` : ''}${text(true)}. رد من صفحتك الرئيسية: ${link}`, relatedId: poll.id,
  })).catch((e) => { console.error('[WAITING_POLL]', e); return 0 }) : 0)
  const place = from ? (await prisma.campus.findUnique({ where: { id: q.campusId }, select: { name: true } }))?.name ?? null : null
  const told = (await tell(own, null)) + (await tell(ids.filter((x) => !own.includes(x)), place))
  return { id: poll.id, asked: ids.length, told }
}

/** An answer = the times that suit ([] = none). `students` = the children this parent answers for; null = the desk. */
export async function answerPoll(i: { pollId: string; studentId: string; picks: string[]; userId: string; students: string[] | null }, user?: Who) {
  const p = await prisma.waitingPoll.findUnique({ where: { id: i.pollId } })
  const missing = () => new WaitingError('NOT_FOUND', 'Question not found · السؤال مش موجود', 404)
  if (!p || (i.students && !i.students.includes(i.studentId))) throw missing()
  const q: Queue = { campusId: p.campusId, subjectId: p.subjectId, levelId: p.levelId }
  if (user && !allowsCampus(await loadPlaces(user), p.campusId)) throw missing()
  if (!(await waitingIn(q, p.fromCampusId)).includes(i.studentId)) throw missing()
  if (p.status !== 'OPEN' || p.until <= new Date()) throw new WaitingError('ENDED', 'This question has ended. Your place in line is the same · السؤال ده خلص. دوركم زي ما هو', 409)
  const picks = [...new Set(i.picks)].filter((x) => optionsOf(p).some((o) => o.id === x))
  const data = { picks: picks as never, answeredById: i.userId, answeredAt: new Date() }
  await prisma.waitingPollAnswer.upsert({ where: { pollId_studentId: { pollId: p.id, studentId: i.studentId } }, create: { pollId: p.id, studentId: i.studentId, ...data }, update: data })
  return { picks }
}

export async function closePoll(user: Who, pollId: string) {
  const p = await prisma.waitingPoll.findUnique({ where: { id: pollId }, select: { campusId: true } })
  if (!p || !allowsCampus(await loadPlaces(user), p.campusId)) throw new WaitingError('NOT_FOUND', 'Question not found · السؤال مش موجود', 404)
  await prisma.waitingPoll.updateMany({ where: { id: pollId, status: 'OPEN' }, data: { status: 'CLOSED', closedAt: new Date() } })
  return { closed: true }
}

/** The last question of a queue with what the families said (kept on the screen after its time, until a new one). */
export async function pollView(q: Queue) {
  const p = await prisma.waitingPoll.findFirst({ where: { ...q, status: 'OPEN' }, orderBy: { createdAt: 'desc' }, include: { answers: true } })
  if (!p) return null
  const answers = p.answers.map((a) => ({ studentId: a.studentId, picks: a.picks as string[] }))
  const options = optionsOf(p)
  const waiting = await waitingIn(q, p.fromCampusId)
  const r = pollResult(options, waiting, answers)
  return { id: p.id, /** the other branch that was asked too */ fromCampusId: p.fromCampusId, asked: waiting.length, options, until: p.until.toISOString(), ended: p.until <= new Date(), counts: r.counts, bestId: r.best?.id ?? null, confirmed: r.confirmed, answered: r.answered, answers: Object.fromEntries(answers.map((a) => [a.studentId, a.picks])) }
}

/** How many confirmed, per queue, for the cards. */
export async function confirmedByQueue(queues: { key: string; campusId: string; subjectId: string; levelId: string | null }[]): Promise<Map<string, number>> {
  const polls = await prisma.waitingPoll.findMany({ where: { status: 'OPEN', campusId: { in: [...new Set(queues.map((q) => q.campusId))] } }, include: { answers: true }, orderBy: { createdAt: 'asc' } })
  const out = new Map<string, number>()
  for (const p of polls) {
    const q = queues.find((x) => x.campusId === p.campusId && x.subjectId === p.subjectId && x.levelId === p.levelId)
    if (q) out.set(q.key, pollResult(optionsOf(p), await waitingIn({ campusId: p.campusId, subjectId: p.subjectId, levelId: p.levelId }, p.fromCampusId), p.answers.map((a) => ({ studentId: a.studentId, picks: a.picks as string[] }))).confirmed)
  }
  return out
}

/** The parent home: the open questions of these children, with the answer already given. */
export async function familyPolls(studentIds: string[]) {
  if (!studentIds.length) return []
  const waits = await prisma.waitingListEntry.findMany({
    where: { studentId: { in: studentIds }, status: 'WAITING', levelId: { not: null } }, distinct: ['studentId', 'campusId', 'levelId'],
    select: { studentId: true, campusId: true, subjectId: true, levelId: true, student: { select: { firstName: true } }, campus: { select: { name: true } }, subject: { select: { name: true } }, level: { select: { name: true } } },
  })
  const out = []
  for (const w of waits) {
    const p = await openPoll({ campusId: w.campusId, subjectId: w.subjectId, levelId: w.levelId! })
    if (!p) continue
    const away = p.campusId !== w.campusId
    const place = away ? (await prisma.campus.findUnique({ where: { id: p.campusId }, select: { name: true } }))?.name ?? '' : w.campus.name
    const a = await prisma.waitingPollAnswer.findUnique({ where: { pollId_studentId: { pollId: p.id, studentId: w.studentId } }, select: { picks: true } })
    out.push({
      pollId: p.id, studentId: w.studentId, child: w.student.firstName, course: `${w.subject.name} — ${w.level?.name ?? ''}`, branch: place, /** another branch than the one he waits in */ away, until: p.until.toISOString(),
      options: optionsOf(p).map((o) => ({ id: o.id, slots: o.slots.map(({ dayOfWeek, time }) => ({ dayOfWeek, time })) })), answer: a ? (a.picks as string[]) : null,
    })
  }
  return out
}
export type FamilyPoll = Awaited<ReturnType<typeof familyPolls>>[number]
