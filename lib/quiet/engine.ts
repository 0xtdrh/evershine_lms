/**
 * S1353: the quiet hours in the database (AppSetting `messages.quiet`) and the morning after them: the WhatsApp messages
 * that were held go out (table HeldMessage), and each family gets ONE summary push. Runs from the badge poll (throttled) and
 * the daily job. Server-only.
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanQuiet, isQuiet, quietSchema, QUIET_DEFAULTS, type QuietSettings } from './rules'

const KEY = 'messages.quiet'
export const quietSettings = async (): Promise<QuietSettings> => cleanQuiet(await getSetting<unknown>(KEY, QUIET_DEFAULTS))
export const isQuietNow = async (at: Date = new Date()) => isQuiet(await quietSettings(), at)

export async function saveQuiet(v: unknown, userId: string): Promise<QuietSettings> {
  const clean = quietSchema.parse(v) as QuietSettings
  await setSetting(KEY, clean, userId)
  return clean
}

/** Kept for the morning. */
export const holdMessage = (phone: string, text: string) => prisma.heldMessage.create({ data: { phone, text } })

/** After the quiet hours (or when they are switched off): everything held goes out, once. */
export async function releaseHeld(now: Date = new Date()): Promise<number> {
  if (await isQuietNow(now)) return 0
  const rows = await prisma.heldMessage.findMany({ where: { sentAt: null }, orderBy: { createdAt: 'asc' }, take: 200 })
  if (!rows.length) return 0
  const { isAutoWhatsAppConfigured, sendWhatsAppText } = await import('@/lib/messaging/whatsapp')
  if (!isAutoWhatsAppConfigured()) return 0
  let sent = 0
  for (const r of rows) {
    // only the run that claims the row sends it
    if (!(await prisma.heldMessage.updateMany({ where: { id: r.id, sentAt: null }, data: { sentAt: new Date() } })).count) continue
    const ok = await sendWhatsAppText(r.phone, r.text, { now: true })
    if (ok) sent++
    else await prisma.heldMessage.update({ where: { id: r.id }, data: { failed: true } })
  }
  return sent
}

let lastSweep = 0
export async function quietSweep(now: Date = new Date(), force = false) {
  if (!force && now.getTime() - lastSweep < 300_000) return { held: 0, people: 0, sent: 0 }
  lastSweep = now.getTime()
  const held = await releaseHeld(now)
  return { held, ...(await (await import('@/lib/push/engine')).quietSummary(now)) }
}
