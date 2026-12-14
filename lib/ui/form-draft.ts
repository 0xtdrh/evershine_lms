import { arCount, AR_NOUN } from '@/lib/i18n/plural'
/**
 * S360 (screens, owner 5/12): a long form keeps a draft in this browser while it is filled, so a lost connection, a
 * closed tab or a wrong tap never loses the work. Pure parts: what is kept (never pictures, passwords or files) and how
 * old a draft may be.
 */
export const DRAFT_DAYS = 7
const SKIP = /password|picture|photo|image|file|token|secret|otp/i

/** pure: the values worth keeping (short text / numbers / booleans / small lists), secrets and big data left out */
export function draftValues(values: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(values ?? {})) {
    if (SKIP.test(k)) continue
    if (typeof v === 'string') { if (v.length && v.length <= 2000 && !v.startsWith('data:')) out[k] = v }
    else if (typeof v === 'number' || typeof v === 'boolean') out[k] = v
    else if (Array.isArray(v) && JSON.stringify(v).length <= 4000) out[k] = v
  }
  return out
}

/** pure: a draft is offered back only when it is recent and has something typed in it */
export function draftUsable(d: { savedAt?: number; values?: Record<string, unknown> } | null, now: number, defaults: Record<string, unknown> = {}): boolean {
  if (!d?.savedAt || !d.values || now - d.savedAt > DRAFT_DAYS * 86_400_000) return false
  return Object.entries(d.values).some(([k, v]) => v !== '' && v !== defaults[k])
}

/** pure: «saved 5 s ago» */
export function savedAgo(savedAt: number, now: number): { en: string; ar: string } {
  const s = Math.max(0, Math.round((now - savedAt) / 1000))
  if (s < 5) return { en: 'just now', ar: 'دلوقتي' }
  if (s < 60) return { en: `${s} s ago`, ar: `من ${s} ثانية` }
  const m = Math.round(s / 60)
  return { en: `${m} min ago`, ar: `من ${arCount(m, AR_NOUN.minute)}` }
}
