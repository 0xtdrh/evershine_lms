/**
 * Step 2 (owner 5/12) — Web Push sender. Keys (VAPID): VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY on the host, else made once
 * and kept in AppSetting `push.vapid` (so it works on any host with no setup; changing them means every phone has to switch
 * notifications on again). Server-only; called by the Notification write hook (lib/push/auto.ts) — never breaks anything.
 */
import webpush from 'web-push'
import { createHash } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { quietSettings } from '@/lib/quiet/engine'
import { isQuiet, lastNight, QUIET_EXEMPT, QUIET_ROLES, quietFor } from '@/lib/quiet/rules'
import { rhythm } from '@/lib/notifications/rhythm'
import { waits } from '@/lib/notifications/rhythm-rules'
import { isGone, payloadOf, quietSummaryRow, SILENT_TYPES, type PushRow } from './rules'

let ready: { publicKey: string } | null = null

export async function vapidKeys(): Promise<{ publicKey: string; privateKey: string }> {
  if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) return { publicKey: process.env.VAPID_PUBLIC_KEY, privateKey: process.env.VAPID_PRIVATE_KEY }
  const saved = await getSetting<{ publicKey: string; privateKey: string } | null>('push.vapid', null)
  if (saved?.publicKey && saved.privateKey) return saved
  const k = webpush.generateVAPIDKeys()
  await setSetting('push.vapid', k)
  return k
}

async function setup() {
  if (ready) return ready
  const k = await vapidKeys()
  webpush.setVapidDetails(process.env.VAPID_SUBJECT || 'mailto:no-reply@technova.local', k.publicKey, k.privateKey)
  ready = { publicKey: k.publicKey }
  return ready
}

export const publicKey = async () => (await setup()).publicKey
export const endpointHash = (endpoint: string) => createHash('sha256').update(endpoint).digest('hex')

export async function saveSubscription(userId: string, sub: { endpoint: string; keys: { p256dh: string; auth: string } }, device: string | null) {
  const hash = endpointHash(sub.endpoint)
  await prisma.pushSubscription.upsert({
    where: { endpointHash: hash },
    create: { userId, endpointHash: hash, endpoint: sub.endpoint, p256dh: sub.keys.p256dh, auth: sub.keys.auth, device: device?.slice(0, 190) ?? null },
    update: { userId, p256dh: sub.keys.p256dh, auth: sub.keys.auth, device: device?.slice(0, 190) ?? null },
  })
}

export async function removeSubscription(userId: string, endpoint: string) {
  await prisma.pushSubscription.deleteMany({ where: { userId, endpointHash: endpointHash(endpoint) } })
}

/** Sends each row to every phone of its person. Returns how many were delivered. */
export async function pushRows(rows: PushRow[], opts: { ignoreQuiet?: boolean } = {}): Promise<number> {
  const list = rows.filter((r) => r.userId && !SILENT_TYPES.has(r.type))
  if (!list.length) return 0
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: [...new Set(list.map((r) => r.userId))] } } })
  if (!subs.length) return 0
  // S591: the tap opens the thing itself — the page depends on who receives it (a parent vs a student)
  const roles = new Map((await prisma.user.findMany({ where: { id: { in: [...new Set(subs.map((x) => x.userId))] } }, select: { id: true, role: true } })).map((u) => [u.id, String(u.role)]))
  const quiet = await quietSettings(), rh = await rhythm()
  await setup()
  let sent = 0
  for (const r of list) {
    // S659: quiet hours — held in the bell, summed up in the morning
    if (!opts.ignoreQuiet && quietFor(quiet, roles.get(r.userId), r.type)) continue
    // S2764: nice-to-know things of a family wait for the Friday message (they are in the bell)
    if (waits(rh, r.type, roles.get(r.userId))) continue
    const body = JSON.stringify(payloadOf(r, roles.get(r.userId)))
    for (const s of subs.filter((x) => x.userId === r.userId)) {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, body, { TTL: 60 * 60 * 24 })
        sent++
        await prisma.pushSubscription.update({ where: { id: s.id }, data: { lastOkAt: new Date() } }).catch(() => {})
      } catch (e) {
        const status = (e as { statusCode?: number }).statusCode
        if (isGone(status)) await prisma.pushSubscription.delete({ where: { id: s.id } }).catch(() => {})
        else console.error('[PUSH]', status ?? (e as Error).message)
      }
    }
  }
  return sent
}

const SUMMARY_KEY = 'messages.quiet.summary'
/** One run sends the summary of a night, however many ask at the same moment. */
async function claimNight(end: Date): Promise<boolean> {
  const night = end.toISOString()
  await prisma.appSetting.createMany({ data: [{ key: SUMMARY_KEY, value: '' }], skipDuplicates: true })
  return (await prisma.appSetting.updateMany({ where: { key: SUMMARY_KEY, value: { not: night } }, data: { value: night } })).count > 0
}

/**
 * S659: in the three hours after the quiet hours end, every family member with a phone subscription who got notifications
 * during them (pickup left out) receives ONE push «N new notifications overnight».
 */
export async function quietSummary(now: Date = new Date()): Promise<{ people: number; sent: number }> {
  const s = await quietSettings()
  const { start: since, end, minutesAgo } = lastNight(s, now)
  if (!s.on || isQuiet(s, now) || minutesAgo > 180 || !(await claimNight(end))) return { people: 0, sent: 0 }
  const subs = await prisma.pushSubscription.findMany({ select: { userId: true }, distinct: ['userId'] })
  if (!subs.length) return { people: 0, sent: 0 }
  const fam = await prisma.user.findMany({ where: { id: { in: subs.map((s) => s.userId) }, role: { in: [...QUIET_ROLES] as never[] } }, select: { id: true } })
  if (!fam.length) return { people: 0, sent: 0 }
  const counts = await prisma.notification.groupBy({
    by: ['userId'],
    where: { userId: { in: fam.map((u) => u.id) }, isRead: false, createdAt: { gte: since, lt: end }, type: { notIn: [...QUIET_EXEMPT] } },
    _count: { _all: true },
  })
  const rows = counts.filter((c) => c._count._all > 0).map((c) => quietSummaryRow(c.userId, c._count._all))
  return { people: rows.length, sent: rows.length ? await pushRows(rows, { ignoreQuiet: true }) : 0 }
}
