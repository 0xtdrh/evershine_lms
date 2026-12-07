/**
 * S336 (browser side): is the database answering? Asks the public /api/health (no sign-in, no details). Used by the
 * «system not available» bar and page, and by fetchApi after a 5xx that did not say why.
 */
export async function databaseUp(): Promise<boolean> {
  try {
    const r = await fetch('/api/health', { cache: 'no-store' })
    const j = await r.json().catch(() => null)
    return Boolean(j?.data?.checks?.database?.ok)
  } catch { return false }
}

export const DB_DOWN_EVENT = 'tn-db-down'
export const DB_UP_EVENT = 'tn-db-up'

let downShown = false
/** The bar is up (the banner calls it); the next request that works takes it down at once. */
export function setDbDownShown(v: boolean) { downShown = v }
/** Called by fetchApi after any request that worked. */
export function noteRequestWorked() {
  if (!downShown || typeof window === 'undefined') return
  downShown = false
  window.dispatchEvent(new Event(DB_UP_EVENT))
}

let lastAsk = 0
/** After an unexplained 5xx: ask once every 15 s at most, and raise the «system not available» bar if the database is down. */
export function checkDatabaseAfterError() {
  if (typeof window === 'undefined' || Date.now() - lastAsk < 15_000) return
  lastAsk = Date.now()
  void databaseUp().then((up) => { if (!up) window.dispatchEvent(new Event(DB_DOWN_EVENT)) })
}
