/**
 * S2426 (owner 24/12 «قبل الاطلاق»): extras a partner asks for from its portal — a workshop, a competition, an extra session, a kit…
 * A catalog with ready prices (per kind of partner) → the partner asks → TechNova sends the price (it may change it) → the partner's
 * manager accepts → done → one line on the next statement. Pure: tested in tests/partner-addons-s2426.test.ts.
 */
export const ADDON_KINDS = ['WORKSHOP', 'COMPETITION', 'EXTRA_SESSION', 'KIT', 'TRIP', 'OTHER'] as const
export type AddonKind = (typeof ADDON_KINDS)[number]
export const ADDON_UNITS = ['ONCE', 'PER_CHILD', 'PER_SESSION', 'PER_ITEM'] as const
export type AddonUnit = (typeof ADDON_UNITS)[number]
export const ADDON_STATES = ['REQUESTED', 'QUOTED', 'ACCEPTED', 'DONE', 'REFUSED', 'DECLINED', 'CANCELLED'] as const
export type AddonState = (typeof ADDON_STATES)[number]

export interface Addon { key: string; kind: AddonKind; name: string; nameAr: string; price: number; unit: AddonUnit; partnerKinds: string[]; note?: string; active: boolean }

export const ADDON_KIND_LABELS: Record<AddonKind, { en: string; ar: string }> = {
  WORKSHOP: { en: 'Workshop', ar: 'ورشة' }, COMPETITION: { en: 'Competition', ar: 'مسابقة' }, EXTRA_SESSION: { en: 'Extra session', ar: 'حصة زيادة' },
  KIT: { en: 'Kit', ar: 'كيت' }, TRIP: { en: 'Visit / trip', ar: 'زيارة / رحلة' }, OTHER: { en: 'Other', ar: 'حاجة تانية' },
}
export const ADDON_UNIT_LABELS: Record<AddonUnit, { en: string; ar: string }> = {
  ONCE: { en: 'once', ar: 'مرة واحدة' }, PER_CHILD: { en: 'per child', ar: 'على كل طفل' }, PER_SESSION: { en: 'per session', ar: 'على كل حصة' }, PER_ITEM: { en: 'per piece', ar: 'على كل قطعة' },
}
export const ADDON_STATE_LABELS: Record<AddonState, { en: string; ar: string }> = {
  REQUESTED: { en: 'Asked — we send the price', ar: 'اتطلب — هنبعت السعر' }, QUOTED: { en: 'Price sent — waiting for you', ar: 'السعر اتبعت — مستنيكم' },
  ACCEPTED: { en: 'Agreed — being prepared', ar: 'اتفقنا — بنجهّزه' }, DONE: { en: 'Done', ar: 'اتعمل' }, REFUSED: { en: 'Not possible', ar: 'مش متاح' },
  DECLINED: { en: 'You said no', ar: 'رفضتوه' }, CANCELLED: { en: 'Cancelled', ar: 'اتلغى' },
}

const num = (v: unknown, max: number) => { const n = Number(v); return Number.isFinite(n) && n >= 0 ? Math.min(max, Math.round(n * 100) / 100) : null }
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** The catalog as saved by staff: bad rows dropped, keys unique. */
export function cleanCatalog(v: unknown): Addon[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<string>(), out: Addon[] = []
  for (const r of v.slice(0, 60)) {
    if (!r || typeof r !== 'object') continue
    const o = r as Record<string, unknown>
    const key = text(o.key, 40).replace(/[^A-Za-z0-9_-]/g, '') || `A${out.length + 1}`
    const name = text(o.name, 80), nameAr = text(o.nameAr, 80)
    const price = num(o.price, 10_000_000)
    if ((!name && !nameAr) || price === null || seen.has(key)) continue
    if (!ADDON_KINDS.includes(o.kind as AddonKind) || !ADDON_UNITS.includes(o.unit as AddonUnit)) continue
    seen.add(key)
    out.push({ key, kind: o.kind as AddonKind, name: name || nameAr, nameAr: nameAr || name, price, unit: o.unit as AddonUnit, partnerKinds: Array.isArray(o.partnerKinds) ? [...new Set(o.partnerKinds.filter((k): k is string => typeof k === 'string').map((k) => k.slice(0, 20)))] : [], ...(text(o.note, 300) && { note: text(o.note, 300) }), active: o.active !== false })
  }
  return out
}

/** What a partner of this kind may ask for. */
export const catalogFor = (catalog: Addon[], partnerKind: string | null) => catalog.filter((a) => a.active && (!a.partnerKinds.length || (partnerKind != null && a.partnerKinds.includes(partnerKind))))

export const addonTotal = (price: number, quantity: number) => Math.round(price * Math.max(1, quantity) * 100) / 100

/** The next state, or why not. `who` = the partner's manager / coordinator, or TechNova staff. */
export function nextState(from: AddonState, action: string, who: 'MANAGER' | 'COORDINATOR' | 'STAFF'): AddonState | string {
  if (who === 'STAFF') {
    if (action === 'quote' && (from === 'REQUESTED' || from === 'QUOTED')) return 'QUOTED'
    if (action === 'refuse' && (from === 'REQUESTED' || from === 'QUOTED')) return 'REFUSED'
    if (action === 'done' && from === 'ACCEPTED') return 'DONE'
    return 'This step is not possible now · الخطوة دي مش ممكنة دلوقتي'
  }
  if (action === 'accept' || action === 'decline') {
    if (who !== 'MANAGER') return 'Only the manager agrees to a price · المدير بس اللي يوافق على السعر'
    return from === 'QUOTED' ? (action === 'accept' ? 'ACCEPTED' : 'DECLINED') : 'There is no price to answer yet · لسه مفيش سعر تردّوا عليه'
  }
  if (action === 'cancel') return from === 'REQUESTED' || from === 'QUOTED' ? 'CANCELLED' : 'It cannot be cancelled now — talk to us · مش ممكن يتلغي دلوقتي — كلّمونا'
  return 'Unknown action · الإجراء ده مش معروف'
}
