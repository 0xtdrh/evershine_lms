/**
 * S2411 + S556 (owner 24/12): the partner settings, read and saved. Rules + layers: ./settings-rules.ts.
 * Company + kinds live in AppSetting `partners.settings`; a partner's own layer lives in `Partner.switches` (with its portal switches).
 */
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { cleanCompany, cleanLayer, resolvePrefs, sourcesOf, SPECS, PARTNER_KINDS, type CompanyPrefs, type PartnerKind, type PartnerPrefs } from './settings-rules'

export const PARTNER_SETTINGS_KEY = 'partners.settings'

export async function companyPrefs(): Promise<CompanyPrefs> { return cleanCompany(await getSetting<unknown>(PARTNER_SETTINGS_KEY, null)) }

/** Save the company layer (kind = null) or one kind's layer. Only the keys sent are kept (a missing key = «as the layer under it»). */
export async function saveCompanyLayer(userId: string, kind: string | null, raw: unknown): Promise<CompanyPrefs> {
  const now = await companyPrefs()
  const layer = cleanLayer(raw)
  if (kind) { if (!(PARTNER_KINDS as readonly string[]).includes(kind)) throw new Error('unknown kind'); now.kinds[kind as PartnerKind] = layer } else now.company = layer
  await setSetting(PARTNER_SETTINGS_KEY, now, userId)
  return now
}

/** The settings one partner works by. */
export async function partnerPrefs(partnerId: string, company?: CompanyPrefs): Promise<PartnerPrefs> {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { kind: true, switches: true } })
  return resolvePrefs(company ?? (await companyPrefs()), p?.kind, p?.switches)
}

/** For the card: every choice with where it comes from. */
export async function partnerPrefsView(partnerId: string) {
  const company = await companyPrefs()
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { kind: true, switches: true } })
  if (!p) return null
  return { kind: p.kind, prefs: resolvePrefs(company, p.kind, p.switches), under: resolvePrefs(company, p.kind, null), from: sourcesOf(company, p.kind, p.switches), own: cleanLayer(p.switches) }
}

/** Save the partner's own layer (inside its switches; the portal switches stay as they are). */
export async function savePartnerLayer(partnerId: string, raw: unknown): Promise<boolean> {
  const p = await prisma.partner.findUnique({ where: { id: partnerId }, select: { switches: true } })
  if (!p) return false
  const sw = p.switches && typeof p.switches === 'object' && !Array.isArray(p.switches) ? { ...(p.switches as Record<string, unknown>) } : {}
  const layer = cleanLayer(raw) as Record<string, unknown>
  for (const section of Object.keys(SPECS)) { if (layer[section]) sw[section] = layer[section]; else delete sw[section] }
  await prisma.partner.update({ where: { id: partnerId }, data: { switches: sw as object } })
  return true
}
