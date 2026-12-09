/**
 * S334 (owner 4/12): system health — how fast each screen and each request is, as the people using it feel it.
 * The browser measures (lib/perf/client.ts) and sends small batches; the server adds them into one row per day + kind + path
 * (PerfStat). Pure rules here: path cleaning, batch checks, and the «slowest» lists for the security page.
 */

/** TAP (S593, owner 9/12): an anonymous count of taps on a part of a screen («home:kid-card») — no person, no ms. */
export type PerfKind = 'PAGE' | 'API' | 'TAP'
export interface PerfSample { kind: PerfKind; path: string; ms: number }
export interface PerfRow { kind: PerfKind; path: string; count: number; totalMs: number; maxMs: number; slowCount: number }

/** A screen that takes longer than this to show its data / a request that takes longer than this counts as «slow». */
export const SLOW_MS: Record<PerfKind, number> = { PAGE: 3000, API: 1500, TAP: Number.MAX_SAFE_INTEGER }
/** «screen:part» — lower-case letters, digits and dashes only (never an id or a name). */
export const TAP_NAME = /^[a-z][a-z-]{1,24}:[a-z][a-z-]{1,32}$/
export const MAX_MS = 120_000
export const MAX_BATCH = 60

const ID_PART = /^(?:[a-z0-9]{20,}|[0-9a-f]{8}-[0-9a-f-]{27,}|\d+|[A-Z]{2,}[-/]\S*\d{3,}\S*|[A-Za-z0-9_-]{32,})$/

/** «/dashboard/students/cmabc…?tab=x» → «/dashboard/students/[id]»: one line per screen, never a person's id. */
export function cleanPath(raw: string): string | null {
  if (typeof raw !== 'string') return null
  let p = raw.split('?')[0].split('#')[0]
  try { p = decodeURIComponent(p) } catch { /* keep as is */ }
  if (!p.startsWith('/') || p.length > 300) return null
  const parts = p.split('/').filter(Boolean).slice(0, 8).map((s) => (ID_PART.test(s) ? '[id]' : s.replace(/[^A-Za-z0-9_.\-[\]]/g, '').slice(0, 40) || '[x]'))
  const out = '/' + parts.join('/')
  return out.length > 190 ? out.slice(0, 190) : out
}

/** Keep only sensible samples; the kind decides which paths are allowed (screens = /dashboard…, requests = /api…). */
export function cleanBatch(input: unknown): PerfSample[] {
  if (!Array.isArray(input)) return []
  const out: PerfSample[] = []
  for (const x of input.slice(0, MAX_BATCH)) {
    if (!x || typeof x !== 'object') continue
    const o = x as Record<string, unknown>
    if (o.kind === 'TAP') {
      if (typeof o.path === 'string' && TAP_NAME.test(o.path)) out.push({ kind: 'TAP', path: o.path, ms: 0 })
      continue
    }
    const kind = o.kind === 'PAGE' || o.kind === 'API' ? o.kind : null
    const ms = typeof o.ms === 'number' && isFinite(o.ms) ? Math.round(o.ms) : -1
    const path = cleanPath(String(o.path ?? ''))
    if (!kind || !path || ms < 0 || ms > MAX_MS) continue
    if (kind === 'API' && (!path.startsWith('/api/') || path.startsWith('/api/perf') || path.startsWith('/api/auth'))) continue
    if (kind === 'PAGE' && !path.startsWith('/dashboard')) continue
    out.push({ kind, path, ms })
  }
  return out
}

/** One batch → one addition per (kind, path). */
export function groupBatch(samples: PerfSample[]): PerfRow[] {
  const m = new Map<string, PerfRow>()
  for (const s of samples) {
    const k = `${s.kind}|${s.path}`
    const r = m.get(k) ?? { kind: s.kind, path: s.path, count: 0, totalMs: 0, maxMs: 0, slowCount: 0 }
    r.count++; r.totalMs += s.ms; r.maxMs = Math.max(r.maxMs, s.ms); if (s.ms >= SLOW_MS[s.kind]) r.slowCount++
    m.set(k, r)
  }
  return [...m.values()]
}

export interface PerfLine { kind: PerfKind; path: string; count: number; avgMs: number; maxMs: number; slowPct: number; prevAvgMs: number | null; change: number | null }

/** Rows of this period (+ the period before) → the slowest first (by average, at least `minCount` samples). */
export function slowest(now: PerfRow[], before: PerfRow[], kind: PerfKind, limit = 15, minCount = 3): PerfLine[] {
  const sum = (rows: PerfRow[]) => {
    const m = new Map<string, PerfRow>()
    for (const r of rows) {
      if (r.kind !== kind) continue
      const x = m.get(r.path) ?? { ...r, count: 0, totalMs: 0, maxMs: 0, slowCount: 0 }
      x.count += r.count; x.totalMs += r.totalMs; x.maxMs = Math.max(x.maxMs, r.maxMs); x.slowCount += r.slowCount
      m.set(r.path, x)
    }
    return m
  }
  const a = sum(now), b = sum(before)
  return [...a.values()]
    .filter((r) => r.count >= minCount)
    .map((r) => {
      const avg = Math.round(r.totalMs / r.count)
      const p = b.get(r.path)
      const prev = p && p.count >= minCount ? Math.round(p.totalMs / p.count) : null
      return { kind, path: r.path, count: r.count, avgMs: avg, maxMs: r.maxMs, slowPct: Math.round((r.slowCount / r.count) * 100), prevAvgMs: prev, change: prev ? Math.round(((avg - prev) / prev) * 100) : null }
    })
    .sort((x, y) => y.avgMs - x.avgMs)
    .slice(0, limit)
}

/** Overall numbers for the head of the card. */
export function overall(rows: PerfRow[], kind: PerfKind) {
  const r = rows.filter((x) => x.kind === kind)
  const count = r.reduce((s, x) => s + x.count, 0)
  const total = r.reduce((s, x) => s + x.totalMs, 0)
  const slow = r.reduce((s, x) => s + x.slowCount, 0)
  return { count, avgMs: count ? Math.round(total / count) : 0, slowPct: count ? Math.round((slow / count) * 100) : 0 }
}

/** S593: the most-tapped parts in the period (with the period before, to see a change). */
export function mostTapped(now: PerfRow[], before: PerfRow[], limit = 30) {
  const prev = new Map(before.filter((r) => r.kind === 'TAP').map((r) => [r.path, r.count]))
  const sum = new Map<string, number>()
  for (const r of now) if (r.kind === 'TAP') sum.set(r.path, (sum.get(r.path) ?? 0) + r.count)
  return [...sum].map(([path, count]) => ({ path, count, prev: prev.get(path) ?? 0 })).sort((a, b) => b.count - a.count).slice(0, limit)
}
