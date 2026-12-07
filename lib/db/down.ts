/**
 * S336 (pre-launch): «the system is not available» instead of a crash when the database is down.
 * The Prisma client notes every «cannot reach the database» error here (lib/prisma.ts); `errors.internal()` then answers
 * 503 DB_UNAVAILABLE with a clear message, the screens show a banner (components/layout/DbDownBanner.tsx) and wait until
 * /api/health says the database is back. Imports nothing: lib/prisma.ts and lib/api-response.ts load it.
 */

/** Prisma / driver codes and words that mean «the database cannot be reached» (not a bad query). */
const CODES = new Set(['P1001', 'P1002', 'P1008', 'P1017', 'P2024'])
const WORDS = /can't reach database server|server has closed the connection|ECONNREFUSED|ECONNRESET|ETIMEDOUT|connection pool|too many connections|Connection lost/i

export function isDbDownError(e: unknown): boolean {
  if (!e || typeof e !== 'object') return false
  const err = e as { code?: unknown; errorCode?: unknown; name?: unknown; message?: unknown }
  if (typeof err.code === 'string' && CODES.has(err.code)) return true
  if (typeof err.errorCode === 'string' && CODES.has(err.errorCode)) return true
  if (err.name === 'PrismaClientInitializationError') return true
  return typeof err.message === 'string' && WORDS.test(err.message)
}

const KEEP_MS = 15_000
let lastDownAt = 0

export function noteDbDown() { lastDownAt = Date.now() }

/** true while a «database down» error was seen in the last few seconds (for everyone: the database is shared). */
export function dbDownRecently(now = Date.now()): boolean {
  return lastDownAt > 0 && now - lastDownAt < KEEP_MS
}

export const DB_DOWN_MESSAGE = 'The system is not available right now — nothing was lost, it comes back by itself in a few minutes · السيستم مش متاح دلوقتي — مفيش حاجة ضاعت، وهيرجع لوحده خلال دقايق'
