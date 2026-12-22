/**
 * N1 Nova Daily (docs/design-N1.md) — PURE rules: 5 game templates (ORDER / PATTERN / ODD_ONE / MAZE / MEMORY) that make a
 * new copy from a seed (child + day, S1915), the round the child sees (no answer inside, S100), grading on the server from
 * the same seed, the game of the day, the streak with a grace day, the 10 thinking skills (level 1–4).
 */
import { z } from 'zod'

export const SKILLS = ['SEQUENCE', 'PATTERNS', 'DEBUG', 'LOGIC', 'SPATIAL', 'MEMORY', 'ESTIMATE', 'PLANNING', 'FOCUS', 'DECOMPOSE'] as const
export type Skill = (typeof SKILLS)[number]
export const SKILL_NAMES: Record<Skill, [string, string]> = {
  SEQUENCE: ['Ordering steps', 'ترتيب الخطوات'], PATTERNS: ['Patterns', 'الأنماط'], DEBUG: ['Spotting the mistake', 'اكتشاف الغلط'],
  LOGIC: ['Logic', 'المنطق'], SPATIAL: ['Shapes and space', 'تخيّل الأشكال'], MEMORY: ['Memory', 'الذاكرة'], ESTIMATE: ['Estimating', 'التقدير'],
  PLANNING: ['Planning', 'التخطيط'], FOCUS: ['Focus', 'التركيز'], DECOMPOSE: ['Breaking a problem down', 'تقسيم المشكلة'],
}
export const TEMPLATES = ['ORDER', 'PATTERN', 'ODD_ONE', 'MAZE', 'MEMORY'] as const
export type Template = (typeof TEMPLATES)[number]
export const TEMPLATE_SKILL: Record<Template, Skill> = { ORDER: 'SEQUENCE', PATTERN: 'PATTERNS', ODD_ONE: 'DEBUG', MAZE: 'PLANNING', MEMORY: 'MEMORY' }

const text = z.object({ ar: z.string().trim().min(1).max(120), en: z.string().trim().max(120).default('') })
export const dataSchemas = {
  ORDER: z.object({ steps: z.array(text).min(3).max(8) }),
  PATTERN: z.object({ mode: z.enum(['NUMBERS', 'SYMBOLS']).default('SYMBOLS'), symbols: z.array(z.string().trim().min(1).max(8)).min(2).max(8).default(['🔴', '🔵', '🟢', '🟡']) }),
  ODD_ONE: z.object({ sets: z.array(z.object({ items: z.array(z.string().trim().min(1).max(60)).min(3).max(6), odd: z.string().trim().min(1).max(60), why: text })).min(1).max(30) })
    .refine((d) => d.sets.every((s) => s.items.includes(s.odd)), { message: 'The odd one must be one of the items · الغلط لازم يكون من الاختيارات' }),
  MAZE: z.object({ walls: z.number().min(0).max(0.4).default(0.25) }),
  MEMORY: z.object({ symbols: z.array(z.string().trim().min(1).max(8)).min(3).max(12).default(['🍎', '🚀', '⭐', '🐱', '🎈', '🌙']), showSeconds: z.number().int().min(2).max(15).default(4) }),
} as const
export const dataSchemaOf = (t: Template) => dataSchemas[t] as z.ZodType<unknown>

/** a small seeded random (mulberry32 over a string hash) — the same seed gives the same game on the server and in the preview */
export function rng(seed: string) {
  let h = 1779033703 ^ seed.length
  for (let i = 0; i < seed.length; i++) { h = Math.imul(h ^ seed.charCodeAt(i), 3432918353); h = (h << 13) | (h >>> 19) }
  let a = h >>> 0
  const next = () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  return { next, int: (lo: number, hi: number) => lo + Math.floor(next() * (hi - lo + 1)), pick: <T,>(arr: readonly T[]) => arr[Math.floor(next() * arr.length)] }
}
export function shuffle<T>(arr: readonly T[], r: ReturnType<typeof rng>): T[] {
  const out = [...arr]
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(r.next() * (i + 1)); [out[i], out[j]] = [out[j], out[i]] }
  return out
}

type Txt = { ar: string; en: string }
export type Round =
  | { template: 'ORDER'; items: { id: number; text: Txt }[] }
  | { template: 'PATTERN'; shown: string[]; options: string[] }
  | { template: 'ODD_ONE'; items: string[] }
  | { template: 'MAZE'; size: number; walls: [number, number][]; start: [number, number]; goal: [number, number]; maxMoves: number }
  | { template: 'MEMORY'; sequence: string[]; options: string[]; showSeconds: number }
type Key = { answer: unknown; why?: Txt }

/** the full round (with its key) — server only */
export function makeRound(t: Template, raw: unknown, difficulty: number, seed: string): { round: Round; key: Key } {
  const r = rng(seed)
  const d = Math.max(1, Math.min(5, Math.round(difficulty)))
  if (t === 'ORDER') {
    const { steps } = dataSchemas.ORDER.parse(raw)
    let items = shuffle(steps.map((s, id) => ({ id, text: { ar: s.ar, en: s.en || s.ar } })), r)
    if (items.every((it, i) => it.id === i)) items = [...items.slice(1), items[0]]
    // S2141 (22/12): after a wrong try the child learns the right order (shown softly as the «💡» line)
    const why = { ar: `الترتيب الصح: ${steps.map((x) => x.ar).join(' ← ')}`, en: `The right order: ${steps.map((x) => x.en || x.ar).join(' → ')}` }
    return { round: { template: 'ORDER', items }, key: { answer: steps.map((_, i) => i), why } }
  }
  if (t === 'PATTERN') {
    const p = dataSchemas.PATTERN.parse(raw)
    if (p.mode === 'NUMBERS') {
      const start = r.int(1, 5 * d), step = r.int(1, 2 + d) * (d >= 4 && r.next() < 0.3 ? -1 : 1)
      const terms = Array.from({ length: 5 }, (_, i) => start + 20 * d + i * step)
      const ans = String(terms[4])
      const options = shuffle([...new Set([ans, String(terms[4] + 1), String(terms[4] - step), String(terms[4] + step), String(terms[3])])].slice(0, 4), r)
      return { round: { template: 'PATTERN', shown: terms.slice(0, 4).map(String), options }, key: { answer: ans } }
    }
    const len = Math.min(p.symbols.length, d >= 3 ? 3 : 2)
    const unit = shuffle(p.symbols, r).slice(0, len)
    if (d >= 4 && unit.length >= 2) unit.push(unit[0])
    const seq = Array.from({ length: unit.length * 2 + 1 }, (_, i) => unit[i % unit.length])
    const ans = seq[seq.length - 1]
    const options = shuffle([...new Set([ans, ...p.symbols])].slice(0, 4), r)
    if (!options.includes(ans)) options[0] = ans
    return { round: { template: 'PATTERN', shown: seq.slice(0, -1), options: shuffle(options, r) }, key: { answer: ans } }
  }
  if (t === 'ODD_ONE') {
    const { sets } = dataSchemas.ODD_ONE.parse(raw)
    const s = r.pick(sets)
    return { round: { template: 'ODD_ONE', items: shuffle(s.items, r) }, key: { answer: s.odd, why: { ar: s.why.ar, en: s.why.en || s.why.ar } } }
  }
  if (t === 'MAZE') {
    const { walls } = dataSchemas.MAZE.parse(raw)
    const size = 4 + d
    for (let tries = 0; tries < 50; tries++) {
      const w: [number, number][] = []
      for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!(x === 0 && y === 0) && !(x === size - 1 && y === size - 1) && r.next() < walls + d * 0.02) w.push([x, y])
      const best = shortest(size, w, [0, 0], [size - 1, size - 1])
      if (best != null && best >= size) return { round: { template: 'MAZE', size, walls: w, start: [0, 0], goal: [size - 1, size - 1], maxMoves: best + 2 + (5 - d) }, key: { answer: best } }
    }
    return { round: { template: 'MAZE', size, walls: [], start: [0, 0], goal: [size - 1, size - 1], maxMoves: 2 * size + 3 }, key: { answer: 2 * (size - 1) } }
  }
  const m = dataSchemas.MEMORY.parse(raw)
  const sequence = Array.from({ length: 2 + d }, () => r.pick(m.symbols))
  return { round: { template: 'MEMORY', sequence, options: [...new Set(m.symbols)], showSeconds: Math.max(2, m.showSeconds - Math.floor(d / 2)) }, key: { answer: sequence } }
}

const MOVES: Record<string, [number, number]> = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }
export function shortest(size: number, walls: [number, number][], s: [number, number], g: [number, number]): number | null {
  const blocked = new Set(walls.map(([x, y]) => `${x},${y}`))
  const seen = new Set([`${s[0]},${s[1]}`]); let q: [number, number][] = [s]; let dist = 0
  while (q.length) {
    const nq: [number, number][] = []
    for (const [x, y] of q) {
      if (x === g[0] && y === g[1]) return dist
      for (const [dx, dy] of Object.values(MOVES)) {
        const nx = x + dx, ny = y + dy, k = `${nx},${ny}`
        if (nx < 0 || ny < 0 || nx >= size || ny >= size || blocked.has(k) || seen.has(k)) continue
        seen.add(k); nq.push([nx, ny])
      }
    }
    q = nq; dist++
  }
  return null
}

/** grade the child's answer against the round made from the same seed (never trusts the browser) */
export function grade(round: Round, key: Key, answer: unknown): { correct: boolean; score: number; max: number } {
  if (round.template === 'ORDER') {
    const a = Array.isArray(answer) ? answer.map(Number) : []
    const exp = key.answer as number[]
    const right = exp.filter((v, i) => a[i] === v).length
    return { correct: right === exp.length && a.length === exp.length, score: right, max: exp.length }
  }
  if (round.template === 'PATTERN' || round.template === 'ODD_ONE') { const ok = String(answer ?? '') === key.answer; return { correct: ok, score: ok ? 1 : 0, max: 1 } }
  if (round.template === 'MEMORY') {
    const a = Array.isArray(answer) ? answer.map(String) : []
    const exp = key.answer as string[]
    const right = exp.filter((v, i) => a[i] === v).length
    return { correct: right === exp.length && a.length === exp.length, score: right, max: exp.length }
  }
  const moves = typeof answer === 'string' ? answer.toUpperCase().replace(/[^UDLR]/g, '') : ''
  if (moves.length > round.maxMoves) return { correct: false, score: 0, max: 1 }
  const blocked = new Set(round.walls.map(([x, y]) => `${x},${y}`))
  let [x, y] = round.start
  for (const c of moves) {
    const [dx, dy] = MOVES[c]; const nx = x + dx, ny = y + dy
    if (nx < 0 || ny < 0 || nx >= round.size || ny >= round.size || blocked.has(`${nx},${ny}`)) return { correct: false, score: 0, max: 1 }
    x = nx; y = ny
  }
  const ok = x === round.goal[0] && y === round.goal[1]
  return { correct: ok, score: ok ? 1 : 0, max: 1 }
}

export const settingsSchema = z.object({
  /** who plays: ENROLLED = children with an active group; FAMILY = any child of a family account (one game a day) */
  whoPlays: z.object({ enrolled: z.boolean().default(true), family: z.boolean().default(false) }).default({ enrolled: true, family: false }),
  extraGames: z.number().int().min(0).max(5).default(2),
  graceDaysPerWeek: z.number().int().min(0).max(3).default(1),
  minSeconds: z.number().int().min(0).max(60).default(3),
  xpPerWin: z.number().int().min(0).max(200).default(10),
  /** S1793: the skills in turn (empty = all, in order) */
  skillOrder: z.array(z.enum(SKILLS)).max(10).default([]),
  /** N2 S2101: the days with a game (0 = Sunday … 6 = Saturday; empty = every day) — a day off never breaks the streak */
  days: z.array(z.number().int().min(0).max(6)).max(7).default([]),
  /** N2 S1945: remind a child who has a streak and has not played yet today (off until switched on; quiet hours still apply) */
  remind: z.object({ on: z.boolean().default(false), hour: z.number().int().min(8).max(21).default(17) }).default({ on: false, hour: 17 }),
  /** N2 S1808: the monthly report to the family on the 1st (switch) */
  monthlyReport: z.boolean().default(true),
})
export type DailySettings = z.infer<typeof settingsSchema>
export const cleanSettings = (v: unknown): DailySettings => { const p = settingsSchema.safeParse(v ?? {}); return p.success ? p.data : settingsSchema.parse({}) }

/** days between two YYYY-MM-DD */
export const dayIndex = (day: string) => Math.floor(Date.parse(`${day}T00:00:00Z`) / 86_400_000)

export type GameLite = { id: string; skill: string; ageMin: number; ageMax: number }
/** the game of the day + the extras (S1793 skill in turn; age; never the same game twice in a day) */
export function pickToday(games: GameLite[], age: number, day: string, childId: string, s: DailySettings): { today: string | null; extras: string[] } {
  const fit = games.filter((g) => age >= g.ageMin && age <= g.ageMax)
  if (!fit.length) return { today: null, extras: [] }
  const order = (s.skillOrder.length ? s.skillOrder : SKILLS).filter((k) => fit.some((g) => g.skill === k))
  const r = rng(`${childId}:${day}`)
  const skill = order.length ? order[dayIndex(day) % order.length] : fit[0].skill
  const pool = fit.filter((g) => g.skill === skill)
  const today = (pool.length ? r.pick(pool) : r.pick(fit)).id
  const extras = shuffle(fit.filter((g) => g.id !== today), r).slice(0, s.extraGames).map((g) => g.id)
  return { today, extras }
}

/** S1732: days in a row (counting today if played, else up to yesterday) — a missed day is forgiven `grace` times in any 7 days */
export function streakDays(played: string[], today: string, grace: number, offDays: number[] = []): { days: number; playedToday: boolean; graceUsed: number } {
  const set = new Set(played.map(dayIndex))
  const t = dayIndex(today)
  const playedToday = set.has(t)
  // N2 S2101: a day with no game counts as neither played nor missed (day index 0 = 1970-01-01, a Thursday)
  const off = (i: number) => offDays.length > 0 && offDays.length < 7 && !offDays.includes((i + 4) % 7)
  let i = playedToday ? t : t - 1, days = 0
  const misses: number[] = []
  for (let guard = 0; guard < 4000; guard++, i--) {
    if (set.has(i)) { days++; continue }
    if (off(i)) continue
    if (misses.length && misses[misses.length - 1] === i + 1) break // two days in a row missed
    const recent = misses.filter((m) => m - i < 7).length
    if (recent >= grace || !set.has(i - 1)) break
    misses.push(i)
  }
  return { days, playedToday, graceUsed: misses.filter((m) => t - m < 7).length }
}

/** S1799: level 1–4 per skill from the last 10 results (right share × how hard) — never from one game */
export function skillLevel(results: { correct: boolean; difficulty: number }[]): { level: number; played: number; pct: number } {
  const last = results.slice(0, 10)
  if (!last.length) return { level: 0, played: 0, pct: 0 }
  const right = last.filter((x) => x.correct)
  const pct = Math.round((right.length / last.length) * 100)
  const hard = right.length ? right.reduce((s, x) => s + x.difficulty, 0) / right.length : 0
  const level = last.length < 3 ? 1 : pct >= 80 && hard >= 4 ? 4 : pct >= 70 && hard >= 3 ? 3 : pct >= 50 ? 2 : 1
  return { level, played: last.length, pct }
}
