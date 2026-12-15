/**
 * Registration د6 «the follow-up» (6/12) — server side. Pure rules: lib/register/follow.ts. Design: docs/design-registration-process.md.
 * - helpMe: «help me choose» → a call task in the CRM (once a day per family).
 * - remindUnfinished (S417): a signed-in family that stopped a day ago → «finish your registration» once (in-app + WhatsApp).
 * - the queue (S421) lives in lib/waiting/offers.ts since 14/12.
 * - followThrottled: the above sweeps, at most every 10 minutes (called from «your work today»; the daily job runs them too).
 */
import { prisma } from '@/lib/prisma'
import { RegisterError } from './engine'
import { familyCallTask } from './crm-task'
import { helpMeAllowed, resumeDue, RESUME_AFTER_H, RESUME_WITHIN_DAYS, type HelpMeInput } from './follow'
import { followClosedGroups } from '@/lib/waiting/engine'
import { expireOffers, offerFreeSeats } from '@/lib/waiting/offers'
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

/** The daily job: every sweep of د6. */
export async function followDaily() {
  const [resume, offers] = [await remindUnfinished(), await expireOffers()]
  await (await import('@/lib/waiting/messages')).remindEnding().catch((e) => console.error('[WAITING_REMIND]', e))
  // S1004: the day before a waiting-list workshop
  await (await import('@/lib/waiting/workshop')).remindWorkshops().catch((e) => console.error('[WAITING_WORKSHOP_REMIND]', e))
  // seats nobody heard about: a family that let an offer pass gets its turn again after a week
  await followClosedGroups()
  const again = await offerFreeSeats()
  return { reminded: resume.sent, offersEnded: offers.ended, offered: offers.offered + again }
}

let lastRun = 0
/** Called often («your work today» counters): at most every 10 minutes per server. */
export async function followThrottled() {
  if (Date.now() - lastRun < 10 * 60_000) return
  lastRun = Date.now()
  await followDaily().catch((e) => console.warn('[REGISTER_FOLLOW]', e))
}
