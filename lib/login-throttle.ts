/**
 * Sign-in throttling: slows down password guessing. Server-only.
 *
 * WHY in our own database (not Upstash/Redis): the owner will move the system
 * from Vercel to Hostinger or another host later; this works anywhere with no
 * extra account. The load is tiny (only FAILED attempts are written).
 *
 * Rules (see lockEndsAt):
 *  - S657 (pentest 9/12): 5 failed attempts on the same account FROM THE SAME DEVICE (IP) within 15 min -> that
 *    account is paused on THAT device for 15 min from the LAST failure. A stranger who knows a parent's phone number
 *    (= the sign-in) can no longer lock the parent out of their own phone.
 *  - 15 failed attempts on the same account from ANY devices within 15 min -> the whole account is paused (guessing
 *    spread over many devices) and the Super Admins are told once.
 *  - 10 failed attempts from the same IP within 15 min   -> that IP, likewise.
 *  A successful sign-in clears the account's counter. Super Admin can unlock
 *  from /dashboard/admin/login-locks.
 *
 * Fails OPEN: if the database check itself errors, sign-in continues as normal
 * (a broken limiter must never lock everyone out).
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { prisma } from '@/lib/prisma'
import { clientIpFrom } from '@/lib/http/client-ip'

export const LOCK_MINUTES = 15
export const MAX_FAILS_PER_DEVICE = 5
export const MAX_FAILS_PER_ACCOUNT = 15
export const MAX_FAILS_PER_IP = 10
const KEEP_HOURS = 24

const LOCK_MS = LOCK_MINUTES * 60_000

/**
 * When a lock ends, given the newest failures (newest first, at most `max`).
 * Locked when the last `max` failures happened within 15 minutes of each other;
 * the lock then lasts 15 minutes from the LAST failure, so it always matches
 * the "paused for 15 minutes" message, however slowly the wrong passwords were
 * typed. Returns null when not locked.
 */
export function lockEndsAt(newestFirst: Date[], max: number, now = Date.now()): Date | null {
  if (newestFirst.length < max) return null
  const newest = newestFirst[0].getTime()
  const oldest = newestFirst[max - 1].getTime()
  if (newest - oldest > LOCK_MS) return null
  const until = newest + LOCK_MS
  return until > now ? new Date(until) : null
}

/** Only failures from the last 2 x 15 minutes can still cause a lock. */
const lookback = () => new Date(Date.now() - 2 * LOCK_MS)

async function recentFailures(where: { identifier: string } | { ip: string } | { identifier: string; ip: string }, max: number): Promise<Date[]> {
  const rows = await prisma.loginAttempt.findMany({
    where: { ...where, createdAt: { gte: lookback() } },
    orderBy: { createdAt: 'desc' },
    take: max,
    select: { createdAt: true },
  })
  return rows.map((r) => r.createdAt)
}

/** Client IP from the proxy headers (Vercel / Hostinger both set x-forwarded-for). */
export function clientIp(request: Request | undefined): string {
  return clientIpFrom(request?.headers) ?? 'unknown'
}

export function accountKey(identifier: string): string {
  return identifier.trim().toLowerCase().slice(0, 191)
}

/** True if this account or this IP is locked right now. */
export async function isLoginLocked(identifier: string, ip: string): Promise<boolean> {
  try {
    const [byDevice, byAccount, byIp] = await Promise.all([
      recentFailures({ identifier, ip }, MAX_FAILS_PER_DEVICE),
      recentFailures({ identifier }, MAX_FAILS_PER_ACCOUNT),
      ip === 'unknown' ? Promise.resolve([] as Date[]) : recentFailures({ ip }, MAX_FAILS_PER_IP),
    ])
    return Boolean(lockEndsAt(byDevice, MAX_FAILS_PER_DEVICE) || lockEndsAt(byAccount, MAX_FAILS_PER_ACCOUNT) || lockEndsAt(byIp, MAX_FAILS_PER_IP))
  } catch (err) {
    console.error('[LOGIN_THROTTLE_CHECK]', err)
    return false
  }
}

/** One device may have this many tries open at the same moment on DIFFERENT accounts (a school computer room). */
export const MAX_OPEN_PER_IP = 30

/**
 * S2640: call it BEFORE the password is checked. The try is written as a failure first and counted after, so guesses sent
 * at the same moment count each other (they all passed isLoginLocked, then 12 passwords were tried on a limit of 5).
 * null = one too many, do not check the password. A right sign-in clears the rows (clearLoginFailures).
 */
export async function openLoginTry(identifier: string, ip: string): Promise<{ id: string | null } | null> {
  try {
    const { id } = await prisma.loginAttempt.create({ data: { identifier, ip }, select: { id: true } })
    const createdAt = { gte: new Date(Date.now() - LOCK_MS) }
    const [device, account, all] = await Promise.all([
      prisma.loginAttempt.count({ where: { identifier, ip, createdAt } }),
      prisma.loginAttempt.count({ where: { identifier, createdAt } }),
      ip === 'unknown' ? 0 : prisma.loginAttempt.count({ where: { ip, createdAt } }),
    ])
    if (device <= MAX_FAILS_PER_DEVICE && account <= MAX_FAILS_PER_ACCOUNT && all <= MAX_OPEN_PER_IP) return { id }
    await dropLoginTry(id)
    return null
  } catch (err) {
    console.error('[LOGIN_THROTTLE_OPEN]', err)
    return { id: null }
  }
}

/** The try was not a wrong one (the password was right, only the app code is still missing). */
export async function dropLoginTry(id: string | null): Promise<void> {
  if (!id) return
  try { await prisma.loginAttempt.deleteMany({ where: { id } }) } catch (err) { console.error('[LOGIN_THROTTLE_DROP]', err) }
}

/** A wrong sign-in. `tryId` = its row from openLoginTry (already counted); without it a row is written now. */
export async function recordLoginFailure(identifier: string, ip: string, tryId: string | null = null): Promise<void> {
  try {
    if (!tryId) await prisma.loginAttempt.create({ data: { identifier, ip } })
    // S657: the failure that locks the WHOLE account (many devices) tells the Super Admins — once (exactly the 15th)
    const all = await prisma.loginAttempt.findMany({ where: { identifier, createdAt: { gte: new Date(Date.now() - LOCK_MS) } }, select: { id: true }, take: MAX_FAILS_PER_ACCOUNT + 1 })
    if (all.length === MAX_FAILS_PER_ACCOUNT) {
      const { securityAlert } = await import('@/lib/security/alerts')
      await securityAlert('ACCOUNT_LOCKED', { text: `${identifier}: ${MAX_FAILS_PER_ACCOUNT} wrong passwords from several devices in ${LOCK_MINUTES} min — paused everywhere for ${LOCK_MINUTES} min (unlock: Sign-in locks)`, textAr: `${identifier}: ${MAX_FAILS_PER_ACCOUNT} باسورد غلط من أكتر من جهاز في ${arCount(LOCK_MINUTES, AR_NOUN.minute)} — اتقفل من كل الأجهزة ${arCount(LOCK_MINUTES, AR_NOUN.minute)} (الفتح: صفحة أقفال الدخول)` })
    }
    await prisma.loginAttempt.deleteMany({ where: { createdAt: { lt: new Date(Date.now() - KEEP_HOURS * 3_600_000) } } })
  } catch (err) {
    console.error('[LOGIN_THROTTLE_RECORD]', err)
  }
}

export async function clearLoginFailures(identifier: string): Promise<void> {
  try {
    await prisma.loginAttempt.deleteMany({ where: { identifier } })
  } catch (err) {
    console.error('[LOGIN_THROTTLE_CLEAR]', err)
  }
}

export interface LockRow { kind: 'account' | 'device' | 'ip'; value: string; ip?: string; failures: number; lockedUntil: string }

/** Accounts and IPs that are locked right now (for the Super Admin page). */
export async function listLocks(): Promise<LockRow[]> {
  const since = lookback()
  const [devices, accounts, ips] = await Promise.all([
    prisma.loginAttempt.groupBy({ by: ['identifier', 'ip'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.loginAttempt.groupBy({ by: ['identifier'], where: { createdAt: { gte: since } }, _count: { _all: true } }),
    prisma.loginAttempt.groupBy({ by: ['ip'], where: { createdAt: { gte: since }, ip: { not: 'unknown' } }, _count: { _all: true } }),
  ])
  const rows: LockRow[] = []
  const whole = new Set<string>()
  for (const a of accounts.filter((x) => x._count._all >= MAX_FAILS_PER_ACCOUNT)) {
    const until = lockEndsAt(await recentFailures({ identifier: a.identifier }, MAX_FAILS_PER_ACCOUNT), MAX_FAILS_PER_ACCOUNT)
    if (until) { whole.add(a.identifier); rows.push({ kind: 'account', value: a.identifier, failures: a._count._all, lockedUntil: until.toISOString() }) }
  }
  // S657: one account paused on one device (shown unless the whole account is paused anyway)
  for (const a of devices.filter((x) => x._count._all >= MAX_FAILS_PER_DEVICE && !whole.has(x.identifier))) {
    const until = lockEndsAt(await recentFailures({ identifier: a.identifier, ip: a.ip }, MAX_FAILS_PER_DEVICE), MAX_FAILS_PER_DEVICE)
    if (until) rows.push({ kind: 'device', value: a.identifier, ip: a.ip, failures: a._count._all, lockedUntil: until.toISOString() })
  }
  for (const a of ips.filter((x) => x._count._all >= MAX_FAILS_PER_IP)) {
    const until = lockEndsAt(await recentFailures({ ip: a.ip }, MAX_FAILS_PER_IP), MAX_FAILS_PER_IP)
    if (until) rows.push({ kind: 'ip', value: a.ip, failures: a._count._all, lockedUntil: until.toISOString() })
  }
  return rows
}

export async function unlock(kind: 'account' | 'device' | 'ip', value: string, ip?: string): Promise<number> {
  const where = kind === 'account' ? { identifier: value } : kind === 'device' ? { identifier: value, ip: ip ?? '' } : { ip: value }
  return (await prisma.loginAttempt.deleteMany({ where })).count
}
