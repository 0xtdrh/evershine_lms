/**
 * Passkey (schools part ب piece 3, owner 16/12): sign in with the phone's fingerprint / face (WebAuthn).
 * Pure rules only — the WebAuthn checks live in passkey.ts. The fingerprint itself never leaves the phone: we keep the
 * PUBLIC key only. For families (parents + students) now; staff keep password + app code (their rules do not change).
 */

export const PASSKEY_ROLES = ['PARENT', 'GUARDIAN', 'STUDENT'] as const
export const canUsePasskey = (role: string | null | undefined) => (PASSKEY_ROLES as readonly string[]).includes(String(role ?? ''))

/** a person keeps at most this many devices */
export const MAX_PASSKEYS = 10
/** a sign-in / add request must be answered within this time */
export const CHALLENGE_MINUTES = 5

/** The site the passkey belongs to: the host name (no port) + the exact origin the browser shows. */
export function rpFrom(siteUrl: string): { rpID: string; origin: string } | null {
  try {
    const u = new URL(siteUrl)
    if (u.protocol !== 'https:' && u.hostname !== 'localhost' && u.hostname !== '127.0.0.1') return null
    return { rpID: u.hostname, origin: u.origin }
  } catch { return null }
}

const BRANDS: [RegExp, string, string][] = [
  [/SM-|Samsung/i, 'Samsung', 'سامسونج'],
  [/Pixel/i, 'Pixel', 'بيكسل'],
  [/Redmi|Xiaomi|\bMi \d|POCO/i, 'Xiaomi', 'شاومي'],
  [/OPPO|CPH\d/i, 'OPPO', 'أوبو'],
  [/vivo/i, 'vivo', 'فيفو'],
  [/HUAWEI|HONOR/i, 'Huawei', 'هواوي'],
  [/realme|RMX\d/i, 'realme', 'ريلمي'],
  [/Infinix/i, 'Infinix', 'إنفينكس'],
]

/** «Samsung phone — 16/12» from the browser's user agent (the person can rename it). */
export function deviceLabel(userAgent: string | null | undefined, day: string): { en: string; ar: string } {
  const ua = String(userAgent ?? '')
  const dm = day.slice(5).split('-').reverse().join('/') // YYYY-MM-DD → DD/MM
  let en = 'Device', ar = 'جهاز'
  if (/iPhone/i.test(ua)) { en = 'iPhone'; ar = 'آيفون' }
  else if (/iPad/i.test(ua)) { en = 'iPad'; ar = 'آيباد' }
  else if (/Android/i.test(ua)) {
    const b = BRANDS.find(([re]) => re.test(ua))
    en = b ? `${b[1]} phone` : 'Android phone'; ar = b ? `موبايل ${b[2]}` : 'موبايل أندرويد'
  } else if (/Windows/i.test(ua)) { en = 'Windows computer'; ar = 'كمبيوتر ويندوز' }
  else if (/Macintosh|Mac OS/i.test(ua)) { en = 'Mac'; ar = 'ماك' }
  return { en: `${en} — ${dm}`, ar: `${ar} — ${dm}` }
}

/** A name the person typed for a device: trimmed, 2–60 letters, else null. */
export function cleanDeviceName(raw: unknown): string | null {
  const s = typeof raw === 'string' ? raw.replace(/\s+/g, ' ').trim() : ''
  return s.length >= 2 && s.length <= 60 ? s : null
}
