/**
 * «ورشة للمستنيين» (docs/design-waiting-list.md, batch 5): one free session for the children of a queue that waits long, so they
 * do not forget us. No group, no invoice, and nobody's place in line changes. The families answer on the waiting card; the desk
 * writes the answer of a family without an account, and ticks who came.
 */
import { time12 } from '@/lib/groups/slot-text'
import { prisma } from '@/lib/prisma'
import { allowsCampus, loadPlaces, type Who } from '@/lib/places/server'
import { cairoToday } from '@/lib/dates/cairo'
import { familyLink } from './messages'
import { WaitingError } from './offers'
import { queueOf, waitingIn, type Queue } from './times'
import type { WorkshopInput } from './follow-rules'

const missing = () => new WaitingError('NOT_FOUND', 'Workshop not found · الورشة مش موجودة', 404)
const dayText = (w: { date: string; time: string }, ar: boolean) =>
  `${new Date(`${w.date}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })} ${time12(w.time, ar)}`

async function tell(studentIds: string[], id: string, text: (child: string) => { title: string; titleAr: string; message: string; messageAr: string }) {
  if (!studentIds.length) return 0
  const { notifyFamilies } = await import('@/lib/notifications/events')
  return notifyFamilies(studentIds, 'WAITING_LIST', (s) => ({ ...text(s.firstName), relatedId: id })).catch((e) => { console.error('[WAITING_WORKSHOP]', e); return 0 })
}

/** Invites every child of the queue. One coming workshop per queue. */
export async function makeWorkshop(user: Who, i: WorkshopInput) {
  const q = await queueOf(user, i.key)
  const today = cairoToday()
  if (i.date <= today) throw new WaitingError('PAST', 'Choose a day after today · اختار يوم بعد النهارده', 400)
  const ids = await waitingIn(q)
  if (!ids.length) throw new WaitingError('EMPTY', 'Nobody is waiting here · مفيش حد مستني هنا')
  const w = await prisma.$transaction(async (tx) => {
    // two people of the desk at the same moment: the level's row is the lock
    await tx.$queryRaw`SELECT id FROM Level WHERE id = ${q.levelId} FOR UPDATE`
    if (await tx.waitingWorkshop.count({ where: { ...q, cancelledAt: null, date: { gte: today } } })) throw new WaitingError('EXISTS', 'This queue has a workshop already · الطابور ده ليه ورشة بالفعل')
    return tx.waitingWorkshop.create({ data: { ...q, title: i.title, date: i.date, time: i.time, minutes: i.minutes, maxKids: i.maxKids ?? null, note: i.note || null, createdById: user.id, guests: { create: ids.map((studentId) => ({ studentId })) } } })
  })
  const place = (await prisma.campus.findUnique({ where: { id: q.campusId }, select: { name: true } }))?.name ?? ''
  const told = await tell(ids, w.id, (child) => ({
    title: `A free workshop for ${child}: ${w.title}`, message: `${dayText(w, false)}, ${place}. Are you coming? Answer on your home page: ${familyLink()}`,
    titleAr: `ورشة مجانية لـ ${child}: ${w.title}`, messageAr: `${dayText(w, true)}، ${place}. جايين؟ ردوا من صفحتكم الرئيسية: ${familyLink()}`,
  }))
  return { id: w.id, invited: ids.length, told }
}

/** Yes / no. `students` = the children this parent answers for; null = the desk. The last seat goes to one child only. */
export async function answerWorkshop(i: { id: string; studentId: string; yes: boolean; userId: string; students: string[] | null }, user?: Who) {
  const w = await prisma.waitingWorkshop.findUnique({ where: { id: i.id } })
  if (!w || (i.students && !i.students.includes(i.studentId)) || (user && !allowsCampus(await loadPlaces(user), w.campusId))) throw missing()
  if (w.cancelledAt || w.date < cairoToday()) throw new WaitingError('ENDED', 'This workshop has ended. Your place in line is the same · الورشة دي خلصت. دوركم زي ما هو')
  await prisma.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM WaitingWorkshop WHERE id = ${w.id} FOR UPDATE`
    const g = await tx.waitingWorkshopGuest.findUnique({ where: { workshopId_studentId: { workshopId: w.id, studentId: i.studentId } } })
    if (!g) throw missing()
    if (i.yes && !g.coming && w.maxKids && (await tx.waitingWorkshopGuest.count({ where: { workshopId: w.id, coming: true } })) >= w.maxKids) throw new WaitingError('FULL', 'The workshop is full. Your place in line is the same · الورشة كملت. دوركم زي ما هو')
    await tx.waitingWorkshopGuest.update({ where: { id: g.id }, data: { coming: i.yes, answeredAt: new Date(), answeredById: i.userId } })
  })
  return { coming: i.yes }
}

const ours = async (user: Who, id: string) => {
  const w = await prisma.waitingWorkshop.findUnique({ where: { id }, include: { guests: true } })
  if (!w || !allowsCampus(await loadPlaces(user), w.campusId)) throw missing()
  return w
}

/** The same words for brothers and sisters are said once: one child for each family. */
async function oneChildPerFamily(studentIds: string[]) {
  const rows = await prisma.student.findMany({ where: { id: { in: studentIds } }, select: { id: true, guardians: { select: { id: true } } } })
  const told = new Set<string>()
  return rows.filter((s) => {
    if (s.guardians.length && s.guardians.every((g) => told.has(g.id))) return false
    s.guardians.forEach((g) => told.add(g.id))
    return true
  }).map((s) => s.id)
}

export async function cancelWorkshop(user: Who, id: string) {
  const w = await ours(user, id)
  const done = await prisma.waitingWorkshop.updateMany({ where: { id, cancelledAt: null, date: { gte: cairoToday() } }, data: { cancelledAt: new Date() } })
  if (done.count) {
    const ids = await oneChildPerFamily(w.guests.filter((g) => g.coming !== false).map((g) => g.studentId))
    const waiting = new Set((await prisma.waitingListEntry.findMany({ where: { studentId: { in: ids }, status: 'WAITING' }, select: { studentId: true } })).map((e) => e.studentId))
    // a child who has his seat by now is not told about a place in line
    for (const waits of [true, false]) await tell(ids.filter((x) => waiting.has(x) === waits), id, () => ({
      title: `The workshop is cancelled: ${w.title}`, message: `${dayText(w, false)}.${waits ? ' Your place in the waiting list is the same.' : ''}`,
      titleAr: `الورشة اتلغت: ${w.title}`, messageAr: `${dayText(w, true)}.${waits ? ' دوركم في قايمة الانتظار زي ما هو.' : ''}`,
    }))
  }
  return { cancelled: true }
}

/** Who came, on the day or after it. */
export async function markCame(user: Who, id: string, studentId: string, came: boolean) {
  const w = await ours(user, id)
  if (w.cancelledAt || w.date > cairoToday()) throw new WaitingError('EARLY', 'Tick who came on the day of the workshop · علّم مين حضر يوم الورشة')
  const r = await prisma.waitingWorkshopGuest.updateMany({ where: { workshopId: id, studentId }, data: { came } })
  if (!r.count) throw missing()
  return { came }
}

/** The workshop of a queue on the desk's page: the coming one, or the last one of the past two weeks (to tick who came). */
export async function workshopView(q: Queue) {
  const since = new Date(Date.now() - 14 * 86_400_000).toISOString().slice(0, 10)
  const w = await prisma.waitingWorkshop.findFirst({ where: { ...q, cancelledAt: null, date: { gte: since } }, orderBy: { date: 'desc' }, include: { guests: true } })
  if (!w) return null
  const kids = await prisma.student.findMany({ where: { id: { in: w.guests.map((g) => g.studentId) } }, select: { id: true, firstName: true, lastName: true, fullNameAr: true } })
  const today = cairoToday()
  return {
    id: w.id, title: w.title, date: w.date, time: w.time, minutes: w.minutes, maxKids: w.maxKids, note: w.note, /** who came can be ticked */ started: w.date <= today, past: w.date < today,
    guests: w.guests.map((g) => { const s = kids.find((k) => k.id === g.studentId); return { studentId: g.studentId, name: s ? s.fullNameAr || `${s.firstName} ${s.lastName}`.trim() : '—', coming: g.coming, came: g.came } }),
  }
}

/** The coming workshop each of these children is invited to, for the family's waiting card. */
export async function invitedTo(studentIds: string[]) {
  const rows = await prisma.waitingWorkshopGuest.findMany({ where: { studentId: { in: studentIds }, workshop: { cancelledAt: null, date: { gte: cairoToday() } } }, include: { workshop: true } })
  return rows.map(({ workshop: w, ...g }) => ({ studentId: g.studentId, campusId: w.campusId, levelId: w.levelId, id: w.id, title: w.title, date: w.date, time: w.time, minutes: w.minutes, note: w.note, coming: g.coming }))
}

/**
 * S1003 (owner 15/12): a child who joins the line AFTER the invites went out is invited to the coming workshop of that
 * line too, while it still has a free seat. Called by joinQueue; never throws (joining must not fail because of it).
 */
export async function inviteLateJoiner(entryId: string): Promise<boolean> {
  try {
    const e = await prisma.waitingListEntry.findUnique({ where: { id: entryId }, select: { studentId: true, campusId: true, subjectId: true, levelId: true } })
    if (!e?.levelId || !e.campusId) return false
    const w = await prisma.waitingWorkshop.findFirst({ where: { campusId: e.campusId, subjectId: e.subjectId, levelId: e.levelId, cancelledAt: null, date: { gt: cairoToday() } }, orderBy: { date: 'asc' } })
    if (!w) return false
    if (w.maxKids && (await prisma.waitingWorkshopGuest.count({ where: { workshopId: w.id, coming: true } })) >= w.maxKids) return false
    const had = await prisma.waitingWorkshopGuest.findUnique({ where: { workshopId_studentId: { workshopId: w.id, studentId: e.studentId } } })
    if (had) return false
    await prisma.waitingWorkshopGuest.create({ data: { workshopId: w.id, studentId: e.studentId } })
    const place = (await prisma.campus.findUnique({ where: { id: w.campusId }, select: { name: true } }))?.name ?? ''
    await tell([e.studentId], w.id, (child) => ({
      title: `A free workshop for ${child}: ${w.title}`, message: `${dayText(w, false)}, ${place}. Are you coming? Answer on your home page: ${familyLink()}`,
      titleAr: `ورشة مجانية لـ ${child}: ${w.title}`, messageAr: `${dayText(w, true)}، ${place}. جايين؟ ردوا من صفحتكم الرئيسية: ${familyLink()}`,
    }))
    return true
  } catch (err) {
    console.error('[WAITING_WORKSHOP_LATE]', err)
    return false
  }
}

const dayAfter = (ymd: string) => new Date(new Date(`${ymd}T12:00:00Z`).getTime() + 86_400_000).toISOString().slice(0, 10)
const REMIND_EN = 'Tomorrow: '
const DESK_EN = 'Not answered yet: '

/**
 * S1004 (owner 15/12): the day before a workshop — a reminder to the families who said «we are coming», and one line to
 * the desk with the children who did not answer yet (to call them). Once per workshop (the notifications sent are the mark);
 * a workshop made in the last 12 hours is not reminded (the invite just went out).
 */
export async function remindWorkshops(now = new Date()): Promise<{ reminded: number; deskTold: number }> {
  const tomorrow = dayAfter(cairoToday())
  const list = await prisma.waitingWorkshop.findMany({ where: { date: tomorrow, cancelledAt: null, createdAt: { lt: new Date(now.getTime() - 12 * 3_600_000) } }, include: { guests: true } })
  let reminded = 0, deskTold = 0
  for (const w of list) {
    const sent = await prisma.notification.count({ where: { relatedId: w.id, title: { startsWith: REMIND_EN } } })
    if (!sent) {
      const coming = await oneChildPerFamily(w.guests.filter((g) => g.coming === true).map((g) => g.studentId))
      const place = (await prisma.campus.findUnique({ where: { id: w.campusId }, select: { name: true } }))?.name ?? ''
      reminded += await tell(coming, w.id, (child) => ({
        title: `${REMIND_EN}${w.title}`, message: `${child}'s free workshop is tomorrow, ${dayText(w, false)}, ${place}. See you!`,
        titleAr: `بكرة: ${w.title}`, messageAr: `ورشة ${child} المجانية بكرة، ${dayText(w, true)}، ${place}. مستنيينكم!`,
      }))
    }
    const open = w.guests.filter((g) => g.coming === null)
    if (open.length && !(await prisma.notification.count({ where: { relatedId: w.id, title: { startsWith: DESK_EN } } }))) {
      const kids = await prisma.student.findMany({ where: { id: { in: open.map((g) => g.studentId) } }, select: { firstName: true, lastName: true, fullNameAr: true } })
      const names = kids.map((s) => s.fullNameAr || `${s.firstName} ${s.lastName}`.trim())
      const { tellDesk } = await import('./offers')
      await tellDesk(w.campusId, w.id, {
        title: `${DESK_EN}${w.title} (tomorrow)`, message: `${open.length} families did not answer the workshop invite yet: ${names.join(', ')}. Call them today.`,
        titleAr: `لسه ماردوش: ${w.title} (بكرة)`, messageAr: `${open.length} عيلة لسه ماردتش على دعوة الورشة: ${names.join('، ')}. كلّمهم النهارده.`,
      })
      deskTold++
    }
  }
  return { reminded, deskTold }
}
