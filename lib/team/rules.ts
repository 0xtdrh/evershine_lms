/**
 * Owner 4/12 (S300–S303) — team rankings + the monthly honour board. Pure. Tests: tests/team-rankings.test.ts.
 * Each person / branch gets several measured numbers; for every number the peers are placed 0–100 (best = 100, a tie shares
 * the place), and the overall mark = the average of the places it has (at least MIN_METRICS numbers, else not ranked).
 * Nobody is judged on one number, and a missing number never counts as zero.
 * Who sees what: the owner / management see every list; anyone else sees only their own place («3 of 12»).
 */

export type Dir = 'HIGH' | 'LOW' // LOW = smaller is better (hours to grade, hours to the first call)
export interface Metric { key: string; dir: Dir; en: string; ar: string; unit?: '%' | 'h' | '/5' | '' }
export interface Subject { id: string; name: string; campus?: string | null; values: Record<string, number | null | undefined> }
export interface Ranked extends Subject { score: number | null; place: number | null; parts: Record<string, number | null> }

export const MIN_METRICS = 2

/** Place of one value among its peers, 0–100 (best 100). One peer = 100. */
export function percentile(values: number[], v: number, dir: Dir): number {
  if (values.length <= 1) return 100
  const better = values.filter((x) => (dir === 'HIGH' ? x > v : x < v)).length
  return Math.round(((values.length - 1 - better) / (values.length - 1)) * 100)
}

/** Ranks subjects on several numbers. Not enough numbers → score null, listed last without a place. */
export function rankTeam(rows: Subject[], metrics: Metric[], minMetrics = MIN_METRICS): Ranked[] {
  const lists = new Map(metrics.map((m) => [m.key, rows.map((r) => r.values[m.key]).filter((x): x is number => typeof x === 'number' && Number.isFinite(x))]))
  const scored = rows.map((r) => {
    const parts: Record<string, number | null> = {}
    const got: number[] = []
    for (const m of metrics) {
      const v = r.values[m.key]
      if (typeof v !== 'number' || !Number.isFinite(v)) { parts[m.key] = null; continue }
      const p = percentile(lists.get(m.key)!, v, m.dir)
      parts[m.key] = p
      got.push(p)
    }
    const score = got.length >= minMetrics ? Math.round(got.reduce((a, b) => a + b, 0) / got.length) : null
    return { ...r, parts, score, place: null as number | null }
  })
  scored.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))
  let place = 0, last: number | null = null, seen = 0
  for (const r of scored) {
    if (r.score === null) continue
    seen++
    if (r.score !== last) { place = seen; last = r.score }
    r.place = place
  }
  return scored
}

/** What a person who is not management may see: only their own row and how many were ranked. */
export function ownView(rows: Ranked[], id: string | null) {
  const ranked = rows.filter((r) => r.place !== null).length
  const me = id ? rows.find((r) => r.id === id) ?? null : null
  return { me, of: ranked }
}

/** The honour board pick: the first ranked row (null if nobody ranked). */
export const best = (rows: Ranked[]) => rows.find((r) => r.place === 1) ?? null

/** Last finished Cairo month «YYYY-MM» before today «YYYY-MM-DD». */
export function lastFinishedMonth(today: string): string {
  const [y, m] = today.slice(0, 7).split('-').map(Number)
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`
}
