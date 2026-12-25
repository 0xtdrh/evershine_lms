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

/**
 * The routes with withOnce(), for the browser: only there may it say «press again, it will not be saved twice».
 * tests/request-once.test.ts compares this list with the routes themselves.
 */
export const ONCE_ROUTES = [
  '/api/accountant/expenses', '/api/accountant/fees/invoices/[id]/payments', '/api/daily/subscribe', '/api/events/[id]/bookings', '/api/events/[id]/host/payments',
  '/api/family-invoice/pay', '/api/fees/[id]/pay', '/api/fees/[id]/pay-from-wallet', '/api/fees/[id]/payments', '/api/groups/[id]/pay-adjustments',
  '/api/guardian-portal/events', '/api/guardian-portal/events/passes', '/api/guardian-portal/family/book', '/api/guardian-portal/invoices/[id]/pay-from-wallet',
  '/api/guardian-portal/one-to-one', '/api/guardian-portal/recorded', '/api/guardian-portal/wallet/transfer', '/api/one-to-one', '/api/one-to-one/[id]/renew',
  '/api/partner-statements/[id]/payments', '/api/recorded', '/api/recorded/[id]/renew', '/api/refunds', '/api/students/[id]/wallet/transfer',
  '/api/teacher-portal/one-to-one-offers/[id]', '/api/treasury/transfers', '/api/wallet/topups',
]
const ONCE_PATHS = ONCE_ROUTES.map((r) => new RegExp(`^${r.replace(/\[id\]/g, '[^/]+')}$`))
export const savesOnce = (endpoint: string) => { const path = endpoint.split('?')[0]; return ONCE_PATHS.some((p) => p.test(path)) }

/** No answer came, or the server stopped in the middle: nobody knows yet. Pressing again is safe, starting over is not. */
export const MAYBE_SAVED = {
  en: 'No answer came back, so we do not know yet if it was saved. Stay on this page, change nothing and press again: it will not be saved twice. If you left the page, look at the list first.',
  ar: 'الرد ماوصلش، فلسه مش عارفين اتسجّلت ولا لأ. خليك في الصفحة، ماتغيّرش حاجة، ودوس تاني: مش هتتسجّل مرتين. لو خرجت من الصفحة، بص على القايمة الأول.',
}
/** S2657: the phone was offline and the browser sent nothing at all — the only case where «it was not sent» is certain. */
export const NOT_SENT = (endpoint: string) => /\/(pay|payments|pay-from-wallet|topups)$/.test(endpoint.split('?')[0])
  ? { en: 'No internet: the payment was not sent. What you typed is still here; press again when the internet is back.', ar: 'مفيش نت، الدفعة ماتبعتتش. اللي كتبته لسه موجود، دوس تاني لما النت يرجع.' }
  : { en: 'No internet: nothing was sent. What you typed is still here; press again when the internet is back.', ar: 'مفيش نت، ومفيش حاجة اتبعتت. اللي كتبته لسه موجود، دوس تاني لما النت يرجع.' }
/** She corrected the amount and pressed: that is a new one, and the try before it may be saved too. */
export const OTHER_TRY = {
  en: ['Look at the list: there may be two', (when: string) => `A try before this one, with other details (${when}), never got its answer, so it may be saved too.`],
  ar: ['بص على القايمة: ممكن يكونوا اتنين', (when: string) => `فيه محاولة قبلها ببيانات تانية (${when}) ردها ماوصلش، فممكن تكون اتسجّلت هي كمان.`],
} as const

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
