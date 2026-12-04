/**
 * Owner 5/12 — the owner's daily WhatsApp summary (server). Rules: ./rules.ts.
 * Sent once a day from the daily job when switched on (AppSetting `owner.dailySummary`), to up to 3 mobiles.
 * Until the WhatsApp Cloud API is set up (phase 4) the card on the owner board shows the text + a «send by WhatsApp» link.
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cairoToday } from '@/lib/dates/cairo'
import { ALL_PLACES } from '@/lib/places/rules'
import { isAutoWhatsAppConfigured, sendWhatsAppText } from '@/lib/messaging/whatsapp'
import { DEFAULT_OWNER_SUMMARY, ownerSummarySchema, summaryMessage, waMeLink, type OwnerSummarySettings } from './rules'

const KEY = 'owner.dailySummary'
export async function ownerSummarySettings(): Promise<OwnerSummarySettings> {
  return ownerSummarySchema.catch(DEFAULT_OWNER_SUMMARY).parse(await getSetting(KEY, DEFAULT_OWNER_SUMMARY))
}
export async function saveOwnerSummarySettings(userId: string, v: Partial<OwnerSummarySettings>) {
  const next = ownerSummarySchema.parse({ ...(await ownerSummarySettings()), ...v })
  await setSetting(KEY, next, userId)
  return next
}

/** The text of today's summary (company-wide numbers). */
export async function buildOwnerSummary(): Promise<string> {
  const owner = await prisma.user.findFirst({ where: { role: 'SUPER_ADMIN', isActive: true }, select: { id: true } })
  const [{ ownerBoard }, { managerMetrics }] = await Promise.all([import('@/lib/owner-board/engine'), import('@/lib/insights/insights')])
  const [board, m] = await Promise.all([ownerBoard({ id: owner?.id ?? 'owner-summary', role: 'SUPER_ADMIN' }, ALL_PLACES), managerMetrics(null)])
  const pick = (k: string) => m.find((x) => x.key === k)?.value ?? 0
  const site = (process.env.NEXTAUTH_URL || process.env.NEXT_PUBLIC_APP_URL || '').replace(/\/$/, '')
  return summaryMessage({ today: cairoToday(), tiles: board.tiles, attention: board.attention, sessionsToday: pick('sessions'), waiting: pick('waiting'), link: site ? `${site}/dashboard/owner-board` : null })
}

/** Preview for the card: text + whether it goes by itself + a ready link per mobile. */
export async function ownerSummaryPreview() {
  const [settings, text] = await Promise.all([ownerSummarySettings(), buildOwnerSummary()])
  return { settings, text, automatic: isAutoWhatsAppConfigured(), links: settings.phones.map((p) => ({ phone: p, url: waMeLink(p, text) })), lastSent: await getSetting<string>('owner.dailySummary.lastSent', '') }
}

/** Send now (button) or from the daily job (once a day). */
export async function sendOwnerSummary(opts: { force?: boolean } = {}) {
  const s = await ownerSummarySettings()
  const today = cairoToday()
  if (!opts.force && (!s.enabled || (await getSetting<string>('owner.dailySummary.lastSent', '')) === today)) return { skipped: true, sent: 0 }
  if (!s.phones.length) return { skipped: true, sent: 0, reason: 'NO_PHONES' }
  const text = await buildOwnerSummary()
  let sent = 0
  for (const p of s.phones) if (await sendWhatsAppText(p, text)) sent++
  if (sent || !opts.force) await setSetting('owner.dailySummary.lastSent', today)
  return { skipped: false, sent, automatic: isAutoWhatsAppConfigured() }
}
