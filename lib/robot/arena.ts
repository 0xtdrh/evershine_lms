/**
 * S106 (1) «ساحة الروبوت» (owner 30/11 «مش شرط لاين فولوَر، أي حاجة نبنيها»): ONE general robot arena that makes many
 * questions — a maze, follow the line, avoid walls, collect things, sort colours… The editor draws the arena (walls,
 * goal, line, colours, things to pick up, the robot's start) and chooses the goal; the student programs the robot with
 * commands (forward, back, turn, pick up) + «repeat», «if / else», «repeat until». The SAME pure simulator runs in the
 * browser (to watch it move) and on the server (to grade it). Pure (tests/robot-arena.test.ts).
 */
import { z } from 'zod'

export const DIRS = ['N', 'E', 'S', 'W'] as const
export type Dir = (typeof DIRS)[number]
export const CELL_KINDS = ['WALL', 'GOAL', 'LINE', 'RED', 'GREEN', 'BLUE', 'YELLOW', 'ITEM'] as const
export type CellKind = (typeof CELL_KINDS)[number]
export const MOVES = ['F', 'B', 'L', 'R', 'PICK'] as const
export type Move = (typeof MOVES)[number]
export const CONDS = ['WALL_AHEAD', 'PATH_AHEAD', 'LINE_AHEAD', 'LINE_LEFT', 'LINE_RIGHT', 'ON_LINE', 'AT_GOAL', 'ITEM_HERE', 'ON_RED', 'ON_GREEN', 'ON_BLUE', 'ON_YELLOW'] as const
export type Cond = (typeof CONDS)[number]
export const GOALS = ['REACH', 'COLLECT', 'FOLLOW'] as const

export const arenaSchema = z.object({
  cols: z.number().int().min(3).max(12).default(6),
  rows: z.number().int().min(3).max(12).default(6),
  /** "x,y" → what is on the cell (x from the left, y from the top, from 0) */
  cells: z.record(z.string().regex(/^\d{1,2},\d{1,2}$/), z.enum(CELL_KINDS)).default({}),
  start: z.object({ x: z.number().int().min(0).max(11), y: z.number().int().min(0).max(11), dir: z.enum(DIRS).default('E') }).default({ x: 0, y: 0, dir: 'E' }),
  /** REACH = end on the goal · COLLECT = pick up every thing (and end on the goal if there is one) · FOLLOW = never leave the line and end on the goal */
  goal: z.enum(GOALS).default('REACH'),
  /** what the student may use */
  moves: z.array(z.enum(MOVES)).default(['F', 'L', 'R']),
  /** repeat / if / repeat-until */
  blocks: z.boolean().default(false),
  /** limits (0 = none) */
  maxCommands: z.number().int().min(0).max(200).default(0),
  /** PROGRAM = the student writes the program · PREDICT = he sees a program and taps where the robot ends */
  mode: z.enum(['PROGRAM', 'PREDICT']).default('PROGRAM'),
  /** PREDICT: the program shown */
  program: z.array(z.unknown()).max(100).default([]),
})
export type Arena = z.infer<typeof arenaSchema>

export type Instr =
  | { op: Move }
  | { op: 'REPEAT'; n: number; body: Instr[] }
  | { op: 'IF'; cond: Cond; not?: boolean; then: Instr[]; else?: Instr[] }
  | { op: 'UNTIL'; cond: Cond; body: Instr[] }

const isMove = (v: unknown): v is Move => (MOVES as readonly string[]).includes(v as string)
const isCond = (v: unknown): v is Cond => (CONDS as readonly string[]).includes(v as string)

/** Reads a program (from the browser — never trusted): bad parts are dropped; depth ≤ 4, ≤ 200 instructions in all. */
export function parseProgram(v: unknown): Instr[] {
  let budget = 200
  const walk = (list: unknown, depth: number): Instr[] => {
    if (!Array.isArray(list) || depth > 4) return []
    const out: Instr[] = []
    for (const x of list) {
      if (budget-- <= 0) break
      if (!x || typeof x !== 'object') continue
      const o = x as Record<string, unknown>
      if (isMove(o.op)) out.push({ op: o.op })
      else if (o.op === 'REPEAT') out.push({ op: 'REPEAT', n: Math.max(1, Math.min(20, Math.round(Number(o.n) || 1))), body: walk(o.body, depth + 1) })
      else if (o.op === 'IF' && isCond(o.cond)) out.push({ op: 'IF', cond: o.cond, not: o.not === true, then: walk(o.then, depth + 1), else: walk(o.else, depth + 1) })
      else if (o.op === 'UNTIL' && isCond(o.cond)) out.push({ op: 'UNTIL', cond: o.cond, body: walk(o.body, depth + 1) })
    }
    return out
  }
  return walk(v, 0)
}

/** how many commands the student used (each block counts 1 + what is inside) */
export function countCommands(p: Instr[]): number {
  return p.reduce((s, i) => s + 1 + ('body' in i ? countCommands(i.body) : 0) + (i.op === 'IF' ? countCommands(i.then) + countCommands(i.else ?? []) : 0), 0)
}
/** which moves / blocks a program uses (to refuse what the question does not allow) */
function uses(p: Instr[], out = new Set<string>()): Set<string> {
  for (const i of p) { out.add(i.op); if ('body' in i) uses(i.body, out); if (i.op === 'IF') { uses(i.then, out); uses(i.else ?? [], out) } }
  return out
}

export interface Step { x: number; y: number; dir: Dir; op: string; picked?: string; crash?: boolean }
export interface RunResult {
  ok: boolean
  /** why it failed (or 'OK') */
  reason: 'OK' | 'CRASH' | 'NOT_AT_GOAL' | 'ITEMS_LEFT' | 'LEFT_LINE' | 'TOO_MANY_COMMANDS' | 'NOT_ALLOWED' | 'TOO_LONG' | 'EMPTY'
  steps: Step[]
  end: { x: number; y: number; dir: Dir }
  picked: number
  items: number
}

const D: Record<Dir, [number, number]> = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] }
const turn = (d: Dir, by: 1 | -1): Dir => DIRS[(DIRS.indexOf(d) + by + 4) % 4]

/** Runs a program in the arena. Stops at a crash (wall / edge) or after 500 moves. */
export function runProgram(a: Arena, program: Instr[]): RunResult {
  const cell = (x: number, y: number): CellKind | 'OUT' | null => (x < 0 || y < 0 || x >= a.cols || y >= a.rows ? 'OUT' : a.cells[`${x},${y}`] ?? null)
  const items = Object.entries(a.cells).filter(([, k]) => k === 'ITEM').map(([p]) => p)
  const taken = new Set<string>()
  let x = Math.min(a.start.x, a.cols - 1), y = Math.min(a.start.y, a.rows - 1), dir: Dir = a.start.dir
  const steps: Step[] = []
  let crash = false, leftLine = false, work = 0
  const lineAt = (cx: number, cy: number) => cell(cx, cy) === 'LINE' || (cell(cx, cy) === 'GOAL' && a.goal === 'FOLLOW')
  const ahead = (d: Dir) => [x + D[d][0], y + D[d][1]] as const
  const test = (c: Cond): boolean => {
    const [fx, fy] = ahead(dir)
    switch (c) {
      case 'WALL_AHEAD': { const k = cell(fx, fy); return k === 'WALL' || k === 'OUT' }
      case 'PATH_AHEAD': { const k = cell(fx, fy); return k !== 'WALL' && k !== 'OUT' }
      case 'LINE_AHEAD': return lineAt(fx, fy)
      case 'LINE_LEFT': { const [lx, ly] = ahead(turn(dir, -1)); return lineAt(lx, ly) }
      case 'LINE_RIGHT': { const [rx, ry] = ahead(turn(dir, 1)); return lineAt(rx, ry) }
      case 'ON_LINE': return lineAt(x, y)
      case 'AT_GOAL': return cell(x, y) === 'GOAL'
      case 'ITEM_HERE': return cell(x, y) === 'ITEM' && !taken.has(`${x},${y}`)
      case 'ON_RED': return cell(x, y) === 'RED'
      case 'ON_GREEN': return cell(x, y) === 'GREEN'
      case 'ON_BLUE': return cell(x, y) === 'BLUE'
      case 'ON_YELLOW': return cell(x, y) === 'YELLOW'
    }
  }
  const exec = (list: Instr[]): boolean => {
    for (const i of list) {
      if (crash || ++work > 2000 || steps.length >= 500) return false
      if (i.op === 'F' || i.op === 'B') {
        const d = i.op === 'F' ? dir : turn(turn(dir, 1), 1)
        const [nx, ny] = [x + D[d][0], y + D[d][1]]
        const k = cell(nx, ny)
        if (k === 'WALL' || k === 'OUT') { crash = true; steps.push({ x, y, dir, op: i.op, crash: true }); return false }
        x = nx; y = ny
        if (a.goal === 'FOLLOW' && !lineAt(x, y)) leftLine = true
        steps.push({ x, y, dir, op: i.op })
      } else if (i.op === 'L' || i.op === 'R') { dir = turn(dir, i.op === 'L' ? -1 : 1); steps.push({ x, y, dir, op: i.op }) }
      else if (i.op === 'PICK') { const p = `${x},${y}`; const got = cell(x, y) === 'ITEM' && !taken.has(p); if (got) taken.add(p); steps.push({ x, y, dir, op: 'PICK', ...(got ? { picked: p } : {}) }) }
      else if (i.op === 'REPEAT') { for (let k = 0; k < i.n; k++) if (!exec(i.body)) return false }
      else if (i.op === 'IF') { if (!exec((test(i.cond) !== !!i.not) ? i.then : i.else ?? [])) return false }
      else if (i.op === 'UNTIL') { let guard = 0; while (!test(i.cond)) { if (++guard > 200 || !exec(i.body) || !i.body.length) return false } }
    }
    return true
  }
  const base = { steps, picked: taken.size, items: items.length }
  const used = uses(program)
  const allowed = new Set<string>([...a.moves, ...(a.blocks ? ['REPEAT', 'IF', 'UNTIL'] : [])])
  if (!program.length) return { ok: false, reason: 'EMPTY', ...base, end: { x, y, dir } }
  if ([...used].some((u) => !allowed.has(u))) return { ok: false, reason: 'NOT_ALLOWED', ...base, end: { x, y, dir } }
  if (a.maxCommands && countCommands(program) > a.maxCommands) return { ok: false, reason: 'TOO_MANY_COMMANDS', ...base, end: { x, y, dir } }
  exec(program)
  const end = { x, y, dir }
  const out = { steps, end, picked: taken.size, items: items.length }
  if (crash) return { ok: false, reason: 'CRASH', ...out }
  if (work > 2000 || steps.length >= 500) return { ok: false, reason: 'TOO_LONG', ...out }
  const hasGoal = Object.values(a.cells).includes('GOAL')
  if (a.goal === 'COLLECT' && taken.size < items.length) return { ok: false, reason: 'ITEMS_LEFT', ...out }
  if (a.goal === 'FOLLOW' && leftLine) return { ok: false, reason: 'LEFT_LINE', ...out }
  if ((a.goal !== 'COLLECT' || hasGoal) && cell(x, y) !== 'GOAL') return { ok: false, reason: 'NOT_AT_GOAL', ...out }
  return { ok: true, reason: 'OK', ...out }
}

/** Problems the editor must fix (no goal, start on a wall, the shown program does not even run…). */
export function checkArena(a: Arena): string[] {
  const out: string[] = []
  const k = a.cells[`${a.start.x},${a.start.y}`]
  if (a.start.x >= a.cols || a.start.y >= a.rows) out.push('the robot starts outside the arena · الروبوت بيبدأ برا الساحة')
  if (k === 'WALL') out.push('the robot starts on a wall · الروبوت بيبدأ على حيطة')
  const hasGoal = Object.values(a.cells).includes('GOAL')
  if (a.goal !== 'COLLECT' && !hasGoal) out.push('put the goal 🏁 · حط الهدف 🏁')
  if (a.goal === 'COLLECT' && !Object.values(a.cells).includes('ITEM')) out.push('put things to pick up ⭐ · حط حاجات تتلم ⭐')
  if (a.goal === 'COLLECT' && !a.moves.includes('PICK')) out.push('allow «pick up» · اسمح بـ «التقط»')
  if (Object.keys(a.cells).some((p) => { const [x, y] = p.split(',').map(Number); return x >= a.cols || y >= a.rows })) out.push('some cells are outside the arena · في خانات برا الساحة')
  if (a.mode === 'PREDICT') {
    const p = parseProgram(a.program)
    if (!p.length) out.push('write the program to show · اكتب البرنامج اللي هيتعرض')
    else if (runProgram({ ...a, moves: [...MOVES], blocks: true, maxCommands: 0 }, p).reason === 'CRASH') out.push('the shown program crashes · البرنامج اللي هيتعرض بيخبط')
  }
  return out
}

/** PREDICT: where the robot ends with the shown program */
export function predictedEnd(a: Arena): { x: number; y: number } {
  const r = runProgram({ ...a, moves: [...MOVES], blocks: true, maxCommands: 0, goal: 'REACH' }, parseProgram(a.program))
  return { x: r.end.x, y: r.end.y }
}

export const REASON_TEXT: Record<RunResult['reason'], [string, string]> = {
  OK: ['Well done — the goal is reached!', 'برافو — الروبوت وصل!'],
  CRASH: ['The robot hit a wall.', 'الروبوت خبط في حيطة.'],
  NOT_AT_GOAL: ['The robot did not end on the goal.', 'الروبوت ما وقفش على الهدف.'],
  ITEMS_LEFT: ['Some things were not picked up.', 'في حاجات ما اتلمّتش.'],
  LEFT_LINE: ['The robot left the line.', 'الروبوت خرج من الخط.'],
  TOO_MANY_COMMANDS: ['Too many commands — try a shorter program.', 'أوامر كتير — جرّب برنامج أقصر.'],
  NOT_ALLOWED: ['That command is not allowed here.', 'الأمر ده مش مسموح هنا.'],
  TOO_LONG: ['The program goes on forever.', 'البرنامج مش بيخلص.'],
  EMPTY: ['Add commands first.', 'ضيف أوامر الأول.'],
}
