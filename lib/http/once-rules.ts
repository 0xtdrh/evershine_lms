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

/**
 * Did the server really answer this press? A refusal (4xx) did: the next press is a new one. No answer, a gateway that gave up
 * (408 / 5xx) or «still being saved» did not: the money may be there, so the next press keeps the key.
 */
export const pressEnded = (status: number, code: string) => status >= 400 && status < 500 && status !== 408 && code !== STILL_RUNNING

const SECRET = /password|passcode|token|secret/i, SECRET_CASED = /(^|_)otp|Otp|OTP|[hH]ash$/
/** The answer as it is kept for two days: nothing secret in it. */
export function withoutSecrets(v: unknown): unknown {
  if (Array.isArray(v)) return v.map(withoutSecrets)
  if (!v || typeof v !== 'object') return v
  return Object.fromEntries(Object.entries(v).filter(([k]) => !SECRET.test(k) && !SECRET_CASED.test(k)).map(([k, x]) => [k, withoutSecrets(x)]))
}
