/**
 * Item 6 batch 6-8: the registration funnel — where people stop in the 3 steps, and a follow-up for the ones who typed a mobile
 * and did not finish (a CRM file + a task to call, after `FOLLOW_AFTER_MIN` minutes, within a week). Pure parts are exported for tests.
 */
import { prisma } from '@/lib/prisma'
import { canonPhone } from '@/lib/forms/rules'

export const FOLLOW_AFTER_MIN = 60
export const FOLLOW_WITHIN_DAYS = 7

/** How many reached each step (a row at step 3 also passed 1 and 2). */
export function funnelCounts(rows: { step: number; finishedAt: Date | null }[]) {
  const reached = (n: number) => rows.filter((r) => r.step >= n || r.finishedAt).length
  const started = reached(1)
  const done = rows.filter((r) => r.finishedAt).length
  return { started, step2: reached(2), step3: reached(3), done, donePct: started ? Math.round((done / started) * 100) : 0 }
}

/** A visitor with a mobile who stopped: time to call? */
export function followUpDue(r: { phone: string | null; finishedAt: Date | null; followedAt: Date | null; updatedAt: Date; createdAt: Date }, now: Date): boolean {
  if (!r.phone || r.finishedAt || r.followedAt) return false
  if (now.getTime() - r.updatedAt.getTime() < FOLLOW_AFTER_MIN * 60_000) return false
  return now.getTime() - r.createdAt.getTime() <= FOLLOW_WITHIN_DAYS * 86_400_000
}

// ── server ───────────────────────────────────────────────────────────────────

/** `guardianId` (د6): a signed-in family — the route fills phone + name from the account, never from the browser. */
export async function trackStep(sid: string, step: number, v: { phone?: string | null; name?: string | null; source?: string | null; mode?: string | null; guardianId?: string | null }) {
  const phone = v.phone ? canonPhone(v.phone) : null
  const cur = await prisma.registerFunnel.findUnique({ where: { sid } })
  if (!cur) {
    await prisma.registerFunnel.create({ data: { sid, step: Math.max(1, Math.min(3, step)), phone, name: v.name?.slice(0, 120) || null, source: v.source?.slice(0, 40) || null, mode: (v.mode ?? 'PUBLIC').slice(0, 6), guardianId: v.guardianId ?? null, stepAt: new Date() } })
    return
  }
  if (cur.finishedAt) return
  await prisma.registerFunnel.update({ where: { sid }, data: { step: Math.max(cur.step, Math.min(3, step)), stepAt: new Date(), ...(phone ? { phone } : {}), ...(v.name ? { name: v.name.slice(0, 120) } : {}) } })
}

export async function markFinished(sid: string | null | undefined) {
  if (!sid) return
  await prisma.registerFunnel.updateMany({ where: { sid, finishedAt: null }, data: { step: 4, finishedAt: new Date() } })
}

/** Daily + «your work today»: the ones who stopped get a CRM file and a task (once). Somebody who registered later is skipped. */
export async function followUpUnfinished(now = new Date()) {
  const rows = await prisma.registerFunnel.findMany({ where: { finishedAt: null, followedAt: null, phone: { not: null }, createdAt: { gte: new Date(now.getTime() - FOLLOW_WITHIN_DAYS * 86_400_000) } }, take: 300 })
  let made = 0
  for (const r of rows) {
    if (!followUpDue(r, now)) continue
    const g = await prisma.guardian.findFirst({ where: { phoneNumber: r.phone! }, select: { id: true } })
    const booked = g ? await prisma.courseBooking.count({ where: { guardianId: g.id, createdAt: { gte: r.createdAt } } }) : 0
    if (booked) { await prisma.registerFunnel.update({ where: { id: r.id }, data: { followedAt: now } }); continue }
    try {
      const { touchContact, crmSettings } = await import('@/lib/crm/engine')
      const { addWorkingHours } = await import('@/lib/crm/journey')
      const cid = await touchContact({ kind: 'FAMILY', name: r.name, phone: r.phone, source: r.source || 'REGISTER', event: { kind: 'FORM', refType: 'REGISTER_STOP', refId: r.id, note: `Started the registration, stopped at step ${r.step} · بدأ التسجيل ووقف في الخطوة ${r.step}` } })
      const owner = cid ? (await prisma.crmContact.findUnique({ where: { id: cid }, select: { ownerId: true } }))?.ownerId ?? null : null
      if (cid) await prisma.crmTask.create({ data: { contactId: cid, assignedToId: owner, title: 'Started the registration and stopped — call to help · بدأ التسجيل ووقف — كلّمه وساعده', dueAt: addWorkingHours(now, 2, (await crmSettings()).workHours) } })
      made++
    } catch (e) { console.warn('[FUNNEL_FOLLOW]', e) }
    await prisma.registerFunnel.update({ where: { id: r.id }, data: { followedAt: now } })
  }
  return { made }
}

let lastRun = 0
/** Called often (the «your work today» counters): runs at most every 10 minutes per server. */
export async function followUpThrottled() {
  if (Date.now() - lastRun < 10 * 60_000) return
  lastRun = Date.now()
  await followUpUnfinished().catch((e) => console.warn('[FUNNEL]', e))
}
