/**
 * N4 (docs/design-N4.md) — PURE: the maze «solver». S2013 the smart hint = the next right step FROM WHERE THE CHILD IS
 * (not a fixed tip); S2012 the replay = the shortest way to show beside the child's; S2014 difficulty is already measured by
 * `shortest` in rules.ts. Runs in the browser and in tests; the walls are part of the round anyway (grading stays on the server).
 */
export type Cell = [number, number]
const STEP: Record<'U' | 'D' | 'L' | 'R', Cell> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }

/** the shortest move string from s to g (U/D/L/R), or null when there is no way */
export function solvePath(size: number, walls: Cell[], s: Cell, g: Cell): string | null {
  const blocked = new Set(walls.map(([x, y]) => `${x},${y}`))
  const from = new Map<string, [string, string]>([[`${s[0]},${s[1]}`, ['', '']]])
  let q: Cell[] = [s]
  while (q.length) {
    const nq: Cell[] = []
    for (const [x, y] of q) {
      if (x === g[0] && y === g[1]) {
        let k = `${x},${y}`, out = ''
        while (from.get(k)![0]) { const [prev, m] = from.get(k)!; out = m + out; k = prev }
        return out
      }
      for (const [m, [dx, dy]] of Object.entries(STEP)) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || blocked.has(k) || from.has(k)) continue
        from.set(k, [`${x},${y}`, m]); nq.push([nx, ny])
      }
    }
    q = nq
  }
  return null
}

/** where a move string ends (stops at the edge / a wall like the server's grading would refuse it) */
export function walk(size: number, walls: Cell[], s: Cell, moves: string): { cells: Cell[]; ok: boolean } {
  const blocked = new Set(walls.map(([x, y]) => `${x},${y}`))
  const cells: Cell[] = [s]; let [x, y] = s
  for (const c of moves) {
    const d = STEP[c as 'U']; if (!d) return { cells, ok: false }
    x += d[0]; y += d[1]
    if (x < 0 || y < 0 || x >= size || y >= size || blocked.has(`${x},${y}`)) return { cells, ok: false }
    cells.push([x, y])
  }
  return { cells, ok: true }
}

/** S2013: the next right step from the child's place (null = stuck in a wall / already there / no way) */
export function hintFrom(size: number, walls: Cell[], s: Cell, moves: string, g: Cell): 'U' | 'D' | 'L' | 'R' | null {
  const w = walk(size, walls, s, moves)
  if (!w.ok) return null
  const at = w.cells[w.cells.length - 1]
  const p = solvePath(size, walls, at, g)
  return p ? (p[0] as 'U') : null
}
