/**
 * Step 2 (owner 5/12) — Web Push sender. Keys (VAPID): VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY on the host, else made once
 * and kept in AppSetting `push.vapid` (so it works on any host with no setup; changing them means every phone has to switch
 * notifications on again). Server-only; called by the Notification write hook (lib/push/auto.ts) — never breaks anything.
 */
import webpush from 'web-push'
import { createHash } from 'node:crypto'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { isGone, payloadOf, SILENT_TYPES, type PushRow } from './rules'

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
export async function pushRows(rows: PushRow[]): Promise<number> {
  const list = rows.filter((r) => r.userId && !SILENT_TYPES.has(r.type))
  if (!list.length) return 0
  const subs = await prisma.pushSubscription.findMany({ where: { userId: { in: [...new Set(list.map((r) => r.userId))] } } })
  if (!subs.length) return 0
  await setup()
  let sent = 0
  for (const r of list) {
    const body = JSON.stringify(payloadOf(r))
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
