/**
 * Night 25/12: one press = one save, also on a bad line. The browser gives every POST a random key; the same press sent again
 * because its answer never came carries the SAME key, and the server (./once.ts) answers it with what it saved the first time.
 * Two equal payments made on purpose have two keys, so both are saved. No search for «something similar» anywhere.
 * Shared by the browser and the server: no server import here.
 */
export const ONCE_HEADER = 'x-request-key'
/** the browser forgets a key after a day; the server keeps the answer for two (KEEP_DAYS), so a kept key always finds it */
export const KEY_LIFE_MS = 24 * 3600_000
export const KEEP_DAYS = 2
/** the first one is still running: ask again with the same key */
export const STILL_RUNNING = 'REQUEST_RUNNING'
/** the first one stopped in the middle and nobody knows what it saved: the person looks at the list, the next press is a new one */
export const NOT_FINISHED = 'REQUEST_NOT_FINISHED'
export const KEY_MISMATCH = 'REQUEST_KEY_MISMATCH'

/** Random, also on a page without https (crypto.randomUUID is not there). */
export function newRequestKey(): string {
  const b = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(b, (x) => x.toString(16).padStart(2, '0')).join('')
}
export const goodKey = (k: string) => /^[A-Za-z0-9-]{16,64}$/.test(k)

/** the route itself answered this very press: refused, or «it may be saved, look at the list first». The next press is a new one. */
export const ENDED_HEADER = 'x-request-ended'
/** the answer is the one saved the first time: nothing new was recorded now */
export const REPEATED_HEADER = 'x-request-repeated'

/**
 * Does the next press get a new key? A first press that was refused (4xx) saved nothing, whoever refused it. After a press whose
 * answer never came the money may be there: only the route may end it (ENDED_HEADER). An answer from a door before the route
 * (401 signed out, two-step sign-in, too many requests, maintenance) says nothing about the first try, so the key stays.
 */
export const pressEnded = (a: { status: number; code: string; ended: boolean }, unanswered: boolean) =>
  a.ended || (!unanswered && a.status >= 400 && a.status < 500 && a.status !== 408 && a.code !== STILL_RUNNING)

const SECRET = /password|passcode|token|secret/i, SECRET_CASED = /(^|_)otp|Otp|OTP|[hH]ash$/
/** The answer as it is kept for two days: nothing secret in it. */
export function withoutSecrets(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutSecrets)
  if (!v || typeof v !== 'object') return v
  return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET.test(k) && !SECRET_CASED.test(k)).map(([k, x]) => [k, withoutSecrets(x)]))
}
