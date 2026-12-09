/**
 * S334 (owner 4/12): the browser side of «system health — speed».
 *  - every request through fetchApi is timed (perfRequestStart / perfRequestEnd, called by lib/api-client.ts);
 *  - a SCREEN is timed from the moment its address changes until its requests are done (quiet for 400 ms);
 *  - samples are sent in small batches every minute and when the tab is hidden (navigator.sendBeacon → /api/perf).
 * Nothing about the person or the data is sent: only the cleaned path and the milliseconds.
 */
type Sample = { kind: 'PAGE' | 'API' | 'TAP'; path: string; ms: number }

const queue: Sample[] = []
let pending = 0
let page: { path: string; start: number; lastEnd: number; timer: ReturnType<typeof setTimeout> | null } | null = null
let started = false

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const onDashboard = () => typeof window !== 'undefined' && window.location.pathname.startsWith('/dashboard')

function push(s: Sample) {
  if (queue.length < 200) queue.push(s)
}

function settlePage() {
  if (!page) return
  if (page.timer) clearTimeout(page.timer)
  page.timer = setTimeout(() => {
    if (!page || pending > 0) return
    const ms = Math.max(0, Math.round((page.lastEnd || now()) - page.start))
    if (ms <= 30_000) push({ kind: 'PAGE', path: page.path, ms })
    page = null
  }, 400)
}

export function perfRequestStart(endpoint: string): number {
  pending++
  return now()
}

export function perfRequestEnd(endpoint: string, t0: number) {
  pending = Math.max(0, pending - 1)
  const t = now()
  if (onDashboard() && endpoint.startsWith('/api/') && !endpoint.startsWith('/api/perf')) push({ kind: 'API', path: endpoint, ms: Math.round(t - t0) })
  if (page) { page.lastEnd = t; if (pending === 0) settlePage() }
}

/** Called by the dashboard layout on every address change. */
export function perfPageStart(path: string) {
  if (!path.startsWith('/dashboard')) return
  if (page?.timer) clearTimeout(page.timer)
  page = { path, start: now(), lastEnd: 0, timer: null }
  // a screen that asks the server nothing within 1.5 s has no data to wait for: not measured
  setTimeout(() => { if (page && page.path === path && pending === 0 && !page.lastEnd) page = null }, 1500)
  startFlushing()
}

function flush() {
  if (!queue.length) return
  const batch = queue.splice(0, 60)
  const body = JSON.stringify({ samples: batch })
  try {
    if (typeof navigator !== 'undefined' && navigator.sendBeacon) navigator.sendBeacon('/api/perf', new Blob([body], { type: 'application/json' }))
    else void fetch('/api/perf', { method: 'POST', body, headers: { 'Content-Type': 'application/json' }, keepalive: true, credentials: 'include' })
  } catch { /* speed numbers must never break a screen */ }
}

function startFlushing() {
  if (started || typeof window === 'undefined') return
  started = true
  setInterval(flush, 60_000)
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flush() })
}

/** S593 (owner 9/12): count a tap on a part of a screen — anonymous («home:kid-card»), sent with the speed batches. */
export function trackTap(name: string) {
  push({ kind: 'TAP', path: name, ms: 0 })
  startFlushing()
}
