/**
 * S312 (fix batch 22/12, ease item «unusual activity alert»): a STAFF sign-in that looks unusual tells the owner (Super Admin)
 * — a sign-in from a device the account never used (the last 10 devices are remembered) or in the night (00:00–05:00 Cairo).
 * Families are never checked. Never blocks the sign-in. The rule is pure (`oddSignIn`, tests/odd-signin.test.ts).
 */
import { createHash } from 'crypto'
import { prisma } from '@/lib/prisma'
import { getSetting, setSetting } from '@/lib/settings/app-settings'
import { securityAlert } from './alerts'

const PORTAL = new Set(['PARENT', 'GUARDIAN', 'STUDENT'])
const KEEP = 10

/** a device = browser family + system, NOT the version (an update must not look like a new device) */
export function deviceOf(userAgent: string): string {
  const ua = userAgent.toLowerCase()
  const os = /android/.test(ua) ? 'android' : /iphone|ipad|ios/.test(ua) ? 'ios' : /windows/.test(ua) ? 'windows' : /mac os/.test(ua) ? 'mac' : /linux/.test(ua) ? 'linux' : 'other'
  const br = /edg\//.test(ua) ? 'edge' : /samsungbrowser/.test(ua) ? 'samsung' : /firefox|fxios/.test(ua) ? 'firefox' : /chrome|crios/.test(ua) ? 'chrome' : /safari/.test(ua) ? 'safari' : 'other'
  return `${os}/${br}`
}

export function oddSignIn(i: { role: string; cairoHour: number; device: string; known: string[] }): { night: boolean; newDevice: boolean } {
  if (PORTAL.has(i.role)) return { night: false, newDevice: false }
  return { night: i.cairoHour >= 0 && i.cairoHour < 5, newDevice: i.known.length > 0 && !i.known.includes(i.device) }
}

export async function checkSignIn(userId: string, role: string, userAgent: string, ip: string) {
  try {
    if (PORTAL.has(role) || !userAgent) return
    const key = `security.devices.${userId}`
    const device = createHash('sha256').update(deviceOf(userAgent)).digest('hex').slice(0, 16)
    const known = await getSetting<string[]>(key, [])
    const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(new Date()))
    const odd = oddSignIn({ role, cairoHour: hour, device, known })
    if (!known.includes(device)) await setSetting(key, [device, ...known].slice(0, KEEP))
    if (!odd.night && !odd.newDevice) return
    const u = await prisma.user.findUnique({ where: { id: userId }, select: { displayName: true, email: true } })
    const who = u?.displayName || u?.email || userId
    const what = [odd.newDevice && { en: `a new device (${deviceOf(userAgent)})`, ar: `جهاز جديد (${deviceOf(userAgent)})` }, odd.night && { en: `at ${hour}:00 at night`, ar: `الساعة ${hour} بالليل` }].filter(Boolean) as { en: string; ar: string }[]
    await securityAlert('ODD_SIGNIN', { text: `${who} signed in from ${what.map((w) => w.en).join(', ')} (IP ${ip})`, textAr: `${who} دخل من ${what.map((w) => w.ar).join('، ')} (IP ${ip})` })
  } catch (e) { console.error('[ODD_SIGNIN]', e) }
}
