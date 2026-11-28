/** Phase 1 error alerts — pure rules (tests/error-alerts.test.ts). */

export type ErrorKind = 'SERVER' | 'API' | 'CLIENT'

const SIX_HOURS = 6 * 3_600_000
export const MAX_ALERTS_PER_HOUR = 10

/** Secrets and personal details never stay in a stored message (tokens, passwords, emails, phones). */
export function cleanMessage(m: unknown): string {
  const s = (typeof m === 'string' ? m : m instanceof Error ? `${m.name}: ${m.message}` : String(m ?? '')).trim() || 'Unknown error'
  return s
    .replace(/(password|passwd|secret|token|apikey|api_key|authorization)\s*[=:]\s*\S+/gi, '$1=***')
    .replace(/mysql:\/\/[^\s'"]+/gi, 'mysql://***')
    .replace(/[\w.+-]+@[\w-]+\.[\w.]+/g, '***@***')
    .replace(/\b01\d{9}\b/g, '01*********')
    .slice(0, 1000)
}

/** The same error = same kind + place + message with numbers, ids and quoted values taken out. */
export function errorSignature(kind: ErrorKind, where: string, message: string): string {
  const path = where.replace(/\?.*$/, '').replace(/\/c[a-z0-9]{20,}/g, '/:id').replace(/\/\d+/g, '/:n')
  const msg = message.replace(/\bc[a-z0-9]{20,}\b/g, ':id').replace(/\d+/g, '#').replace(/(['"`]).*?\1/g, '"…"').slice(0, 300)
  return `${kind}|${path}|${msg}`
}

/** First time → tell; then at most once every 6 hours per error; never more than 10 alerts an hour in all. */
export function shouldNotify(lastNotifiedAt: Date | null, now: Date, sentLastHour: number): boolean {
  if (sentLastHour >= MAX_ALERTS_PER_HOUR) return false
  return !lastNotifiedAt || now.getTime() - lastNotifiedAt.getTime() >= SIX_HOURS
}

/** The API route a stack points at (…/app/api/groups/[id]/route.js → /api/groups/[id]). */
export function routeFromStack(stack: string | undefined): string {
  if (!stack) return 'api'
  for (const line of stack.split('\n')) {
    const m = line.replace(/\\/g, '/').match(/app(\/api\/[^\s:)]*?)\/route\.[jt]sx?/)
    if (m) return m[1]
  }
  return 'api'
}

/** Screen errors that are not bugs (a new version was deployed; the network dropped). */
export function ignorableClientError(message: string): boolean {
  return /ChunkLoadError|Loading chunk|Failed to load chunk|Failed to fetch|NetworkError|Load failed|ResizeObserver loop/i.test(message)
}

/** A 48-hex key for a signature, plain JavaScript (no `crypto`: this file may be bundled for the edge too). */
export function hashKey(s: string): string {
  const part = (seed: number) => {
    let h1 = 0xdeadbeef ^ seed, h2 = 0x41c6ce57 ^ seed
    for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); h1 = Math.imul(h1 ^ c, 2654435761); h2 = Math.imul(h2 ^ c, 1597334677) }
    h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909)
    h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909)
    return (h2 >>> 0).toString(16).padStart(8, '0') + (h1 >>> 0).toString(16).padStart(8, '0')
  }
  return part(1) + part(2) + part(3)
}
