/**
 * Registration د6 «the follow-up» (6/12) — server side. Pure rules: lib/register/follow.ts. Design: docs/design-registration-process.md.
 * - helpMe: «help me choose» → a call task in the CRM (once a day per family).
 * - remindUnfinished (S417): a signed-in family that stopped a day ago → «finish your registration» once (in-app + WhatsApp).
 * - offerFreedSeats / expireOffers (S421): a freed seat waits for the first family in the queue for N hours, then the next.
 * - followThrottled: the above sweeps, at most every 10 minutes (called from «your work today»; the daily job runs them too).
 */
import { prisma } from '@/lib/prisma'
import { RegisterError } from './engine'
import { familyCallTask } from './crm-task'
import { helpMeAllowed, resumeDue, whoToOffer, RESUME_AFTER_H, RESUME_WITHIN_DAYS, type HelpMeInput, type QueueEntry } from './follow'
import type { Who } from './http'

const H = 3_600_000
const siteUrl = () => (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_SITE_URL || '').replace(/\/$/, '')
const HELP_REF = 'REGISTER_HELP'
const STEP_NAME = ['', 'who? · مين؟', 'what and when? · إيه وإمتى؟', 'confirm · التأكيد']

// ── «help me choose» ─────────────────────────────────────────────────────────

export async function helpMe(w: Who, v: HelpMeInput) {
  if (w.kind !== 'FAMILY') throw new RegisterError('FAMILY_ONLY', 'For families · للعيلات بس', 403)
  const contact = await prisma.crmContact.findFirst({ where: { guardianId: w.guardianId }, select: { id: true } })
  const last = contact ? await prisma.crmEvent.findFirst({ where: { contactId: contact.id, refType: HELP_REF }, orderBy: { at: 'desc' }, select: { at: true } }) : null
  if (!helpMeAllowed(last?.at ?? null, new Date())) return { asked: false }
  const note = v.note?.trim()
  const id = await familyCallTask(w.guardianId, {
    refType: HELP_REF, refId: w.guardianId, workingHours: 2,
    note: `Asked for help choosing at step «${STEP_NAME[v.step ?? 1]}»${note ? `: ${note}` : ''} · طلب مساعدة في الاختيار${note ? `: ${note}` : ''}`,
    title: 'Help the family choose a group — call · ساعد العيلة تختار الجروب — كلّمهم',
  })
  return { asked: !!id }
}

// ── S417 «finish your registration» ──────────────────────────────────────────

export async function remindUnfinished(now = new Date()) {
  const rows = await prisma.registerFunnel.findMany({
    where: { guardianId: { not: null }, finishedAt: null, remindedAt: null, stepAt: { lte: new Date(now.getTime() - RESUME_AFTER_H * H) }, createdAt: { gte: new Date(now.getTime() - RESUME_WITHIN_DAYS * 24 * H) } },
    take: 300,
  })
  const { notifyGuardian } = await import('@/lib/notifications/events')
  let sent = 0
  const done = new Set<string>()
  for (const r of rows) {
    if (!resumeDue(r, now)) continue
    // claim first: two runs at the same moment send once
    const claimed = await prisma.registerFunnel.updateMany({ where: { id: r.id, remindedAt: null }, data: { remindedAt: now } })
    if (!claimed.count || done.has(r.guardianId!)) continue
    done.add(r.guardianId!)
    const booked = await prisma.courseBooking.count({ where: { guardianId: r.guardianId!, createdAt: { gte: r.createdAt } } })
    if (booked) continue
    // a family that started again on another day hears it once a week at most
    const userId = (await prisma.guardian.findUnique({ where: { id: r.guardianId! }, select: { userId: true } }))?.userId
    if (!userId || (await prisma.notification.count({ where: { userId, type: 'REGISTER_RESUME', createdAt: { gte: new Date(now.getTime() - RESUME_WITHIN_DAYS * 24 * H) } } }))) continue
    const link = `${siteUrl()}/register`
    const ok = await notifyGuardian(r.guardianId!, 'REGISTER_RESUME', {
      title: 'Finish your registration', message: `You started registering with TechNova. It takes one minute to finish: ${link}`,
      titleAr: 'كمّل تسجيلك', messageAr: `بدأت التسجيل في TechNova ولسه ماخلصتش. كمّله في دقيقة: ${link}`, relatedId: r.id,
    })
    if (ok) sent++
  }
  return { sent }
}

// ── S421 the queue moves by itself ───────────────────────────────────────────

const groupLabel = (g: { className: string; sectionName: string | null }) => [g.className, g.sectionName].filter(Boolean).join(' ')

/** A seat freed up in this group: offer it to the first families in line (never throws). */
export async function offerFreedSeats(groupId: string) {
  try {
    const { groupSeats } = await import('@/lib/groups/capacity')
    const { registerSettings } = await import('./engine')
    const entries = await prisma.waitingListEntry.findMany({ where: { classSectionId: groupId, status: 'WAITING' }, select: { id: true, createdAt: true, offeredAt: true, offerUntil: true } })
    if (!entries.length) return { offered: 0 }
    const seats = await groupSeats(groupId)
    if (seats.full) return { offered: 0 }
    const bookings = await prisma.courseBooking.findMany({ where: { waitingEntryId: { in: entries.map((e) => e.id) }, status: 'WAITING' }, select: { id: true, guardianId: true, waitingEntryId: true, studentId: true } })
    const byEntry = new Map(bookings.map((b) => [b.waitingEntryId!, b]))
    const queue: QueueEntry[] = entries.map((e) => ({ ...e, family: byEntry.has(e.id) }))
    const now = new Date()
    const ids = whoToOffer(queue, seats.free, now)
    if (!ids.length) return { offered: 0 }
    const hours = (await registerSettings()).offerHours
    const until = new Date(now.getTime() + hours * H)
    const g = await prisma.classSection.findUnique({ where: { id: groupId }, select: { className: true, sectionName: true } })
    const { notifyGuardian } = await import('@/lib/notifications/events')
    const when = until.toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
    const whenEn = until.toLocaleString('en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
    // claim first (each entry once), then make sure two runs at the same moment did not offer one seat twice
    const mine: string[] = []
    for (const id of ids) {
      const claimed = await prisma.waitingListEntry.updateMany({ where: { id, status: 'WAITING', offeredAt: null }, data: { offeredAt: now, offerUntil: until } })
      if (claimed.count) mine.push(id)
    }
    const after = await groupSeats(groupId)
    const over = after.max == null ? 0 : Math.max(0, after.count - after.max)
    for (const id of mine.splice(Math.max(0, mine.length - over))) {
      await prisma.waitingListEntry.updateMany({ where: { id, offeredAt: now }, data: { offeredAt: null, offerUntil: null } })
    }
    const link = `${siteUrl()}/dashboard/my-children#family`
    for (const id of mine) {
      const b = byEntry.get(id)!
      await notifyGuardian(b.guardianId, 'SEAT_OFFER', {
        title: `A seat is free for you in ${g ? groupLabel(g) : 'the group'}`, message: `It waits for you until ${whenEn}. Open «My bookings» and press «Take the seat»: ${link}`,
        titleAr: `فضي مكان ليك في ${g ? groupLabel(g) : 'الجروب'}`, messageAr: `المكان مستنيك لحد ${when}. افتح «حجوزاتي» واضغط «احجز المكان»: ${link}`, relatedId: b.id,
      })
    }
    return { offered: mine.length }
  } catch (e) {
    console.error('[SEAT_OFFER]', groupId, e)
    return { offered: 0 }
  }
}

/** Offers past their time: closed (never offered to the same family again) and the seat goes to the next one in line. */
export async function expireOffers(now = new Date()) {
  const ended = await prisma.waitingListEntry.findMany({ where: { status: 'WAITING', offerUntil: { lte: now } }, select: { id: true, classSectionId: true }, take: 200 })
  if (!ended.length) return { ended: 0, offered: 0 }
  await prisma.waitingListEntry.updateMany({ where: { id: { in: ended.map((e) => e.id) }, offerUntil: { lte: now } }, data: { offerUntil: null } })
  let offered = 0
  for (const groupId of new Set(ended.map((e) => e.classSectionId).filter(Boolean) as string[])) offered += (await offerFreedSeats(groupId)).offered
  return { ended: ended.length, offered }
}

/** The daily job: every sweep of د6. */
export async function followDaily() {
  const [resume, offers] = [await remindUnfinished(), await expireOffers()]
  return { reminded: resume.sent, offersEnded: offers.ended, offered: offers.offered }
}

let lastRun = 0
/** Called often («your work today» counters): at most every 10 minutes per server. */
export async function followThrottled() {
  if (Date.now() - lastRun < 10 * 60_000) return
  lastRun = Date.now()
  await followDaily().catch((e) => console.warn('[REGISTER_FOLLOW]', e))
}
