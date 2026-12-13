'use client'

/**
 * S106 (1) «ساحة الروبوت» (owner 30/11): the arena on screen, the student's program builder (tap commands; «repeat»,
 * «if», «repeat until» hold commands inside them), the run animation, «predict where it ends», and the editor that
 * draws the arena. Mobile first: big squares, big buttons, no dragging needed. The server runs the program again to grade.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import { L } from '@/lib/i18n/client'
import { arenaSchema, CONDS, countCommands, MOVES, parseProgram, REASON_TEXT, runProgram, type Arena, type CellKind, type Cond, type Instr, type Step } from '@/lib/robot/arena'
import { CornerDownRight, Pause, Play, RotateCcw, Trash2, X } from 'lucide-react'

// ── the arena ──────────────────────────────────────────────────────────────────────────────────────────────────
const CELL_STYLE: Record<CellKind, string> = {
  WALL: 'bg-slate-700', GOAL: 'bg-emerald-100', LINE: 'bg-slate-900/80', RED: 'bg-rose-300', GREEN: 'bg-green-300', BLUE: 'bg-sky-300', YELLOW: 'bg-amber-200', ITEM: 'bg-white',
}
const CELL_ICON: Partial<Record<CellKind, string>> = { GOAL: '🏁', ITEM: '⭐' }
const ROT = { N: 0, E: 90, S: 180, W: 270 } as const

export function ArenaGrid({ a, robot, trail, picked, onCell, mark, crash }: {
  a: Arena; robot?: { x: number; y: number; dir: keyof typeof ROT } | null; trail?: Set<string>; picked?: Set<string>
  onCell?: (x: number, y: number) => void; mark?: { x: number; y: number } | null; crash?: boolean
}) {
  const r = robot ?? a.start
  return (
    <div dir="ltr" className="grid w-full max-w-md select-none gap-0.5 rounded-lg bg-slate-300 p-0.5" style={{ gridTemplateColumns: `repeat(${a.cols}, minmax(0, 1fr))` }}>
      {Array.from({ length: a.rows * a.cols }, (_, n) => {
        const x = n % a.cols, y = Math.floor(n / a.cols), key = `${x},${y}`
        const k = a.cells[key]
        const here = r.x === x && r.y === y
        const isMark = mark && mark.x === x && mark.y === y
        return (
          <button key={key} type="button" disabled={!onCell} onClick={() => onCell?.(x, y)}
            className={`relative flex aspect-square items-center justify-center rounded-sm text-base sm:text-xl ${k ? CELL_STYLE[k] : 'bg-white'} ${trail?.has(key) && !k ? 'bg-indigo-100' : ''} ${isMark ? 'ring-4 ring-inset ring-rose-500' : ''} ${onCell ? 'cursor-pointer' : 'cursor-default'}`}>
            {k && CELL_ICON[k] && !(k === 'ITEM' && picked?.has(key)) && <span>{CELL_ICON[k]}</span>}
            {here && <span className={`absolute inset-0 flex items-center justify-center text-xl transition-transform duration-200 sm:text-2xl ${crash ? 'animate-pulse' : ''}`} style={{ transform: `rotate(${ROT[r.dir]}deg)` }}><span className="leading-none">🔼</span></span>}
          </button>
        )
      })}
    </div>
  )
}

// ── the program builder ────────────────────────────────────────────────────────────────────────────────────────
type Node = Instr & { _id: string }
const uid = () => Math.random().toString(36).slice(2, 9)
const MOVE_LABEL: Record<string, [string, string, string]> = { F: ['⬆', 'Forward', 'قدّام'], B: ['⬇', 'Back', 'ورا'], L: ['↺', 'Turn left', 'لف شمال'], R: ['↻', 'Turn right', 'لف يمين'], PICK: ['✋', 'Pick up', 'التقط'] }
const COND_LABEL: Record<Cond, [string, string]> = {
  WALL_AHEAD: ['a wall ahead', 'قدامه حيطة'], PATH_AHEAD: ['the way ahead is free', 'الطريق قدامه فاضي'], LINE_AHEAD: ['line ahead', 'الخط قدامه'],
  LINE_LEFT: ['line on the left', 'الخط على شماله'], LINE_RIGHT: ['line on the right', 'الخط على يمينه'], ON_LINE: ['on the line', 'واقف على الخط'],
  AT_GOAL: ['at the goal', 'وصل الهدف'], ITEM_HERE: ['a thing here', 'في حاجة هنا'], ON_RED: ['on red', 'على الأحمر'], ON_GREEN: ['on green', 'على الأخضر'], ON_BLUE: ['on blue', 'على الأزرق'], ON_YELLOW: ['on yellow', 'على الأصفر'],
}
type Slot = { id: string; branch: 'body' | 'then' | 'else' } | null

function withIds(p: Instr[]): Node[] {
  return p.map((i) => ({ ...i, _id: uid(), ...('body' in i ? { body: withIds(i.body) } : {}), ...(i.op === 'IF' ? { then: withIds(i.then), else: withIds(i.else ?? []) } : {}) }) as Node)
}
function mapTree(list: Node[], f: (n: Node) => Node | null): Node[] {
  return list.flatMap((n) => {
    const m = f(n)
    if (!m) return []
    const k = { ...m } as Node & { body?: Node[]; then?: Node[]; else?: Node[] }
    if (k.body) k.body = mapTree(k.body, f)
    if (k.then) k.then = mapTree(k.then, f)
    if (k.else) k.else = mapTree(k.else, f)
    return [k as Node]
  })
}
const strip = (list: Node[]): Instr[] => JSON.parse(JSON.stringify(list, (key, v) => (key === '_id' ? undefined : v)))

export function ProgramBuilder({ a, program, setProgram, disabled }: { a: Arena; program: Instr[]; setProgram: (p: Instr[]) => void; disabled?: boolean }) {
  const [tree, setTree] = useState<Node[]>(() => withIds(program))
  const [slot, setSlot] = useState<Slot>(null)
  const put = (t: Node[]) => { setTree(t); setProgram(strip(t)) }
  const add = (n: Instr) => {
    const node = withIds([n])[0]
    if (!slot) return put([...tree, node])
    put(mapTree(tree, (x) => (x._id === slot.id ? ({ ...x, [slot.branch]: [...(((x as unknown as Record<string, Node[]>)[slot.branch]) ?? []), node] } as Node) : x)))
  }
  const remove = (id: string) => { put(mapTree(tree, (x) => (x._id === id ? null : x))); if (slot?.id === id) setSlot(null) }
  const change = (id: string, p: Partial<Instr>) => put(mapTree(tree, (x) => (x._id === id ? ({ ...x, ...p } as Node) : x)))
  const used = countCommands(strip(tree))

  const row = (n: Node, depth: number): React.ReactNode => {
    const box = (branch: 'body' | 'then' | 'else', label: string) => {
      const list = ((n as unknown as Record<string, Node[]>)[branch]) ?? []
      const on = slot?.id === n._id && slot.branch === branch
      return (
        <div className={`ms-3 border-s-2 ps-2 ${on ? 'border-indigo-500' : 'border-slate-200'}`}>
          <button type="button" disabled={disabled} onClick={() => setSlot(on ? null : { id: n._id, branch })} className={`my-0.5 flex min-h-8 items-center gap-1 rounded px-2 text-xs ${on ? 'bg-indigo-600 font-semibold text-white' : 'bg-slate-100 text-slate-600'}`}><CornerDownRight className="h-3 w-3" /> {label} {disabled ? '' : on ? L('(adding here)', '(بتضيف هنا)') : L('— tap to add inside', '— دوس علشان تضيف جوّه')}</button>
          {list.map((c) => row(c, depth + 1))}
        </div>
      )
    }
    const head = (content: React.ReactNode) => (
      <div className="flex min-h-9 items-center gap-1 rounded-md bg-white px-1 text-sm shadow-sm">
        <span className="min-w-0 flex-1">{content}</span>
        {!disabled && <button type="button" onClick={() => remove(n._id)} aria-label={L('Remove', 'شيل')} className="flex h-8 w-8 items-center justify-center text-slate-400"><X className="h-4 w-4" /></button>}
      </div>
    )
    const condSel = (c: Cond, onC: (c: Cond) => void) => <select disabled={disabled} className="h-8 rounded border border-slate-200 bg-white px-1 text-xs" value={c} onChange={(e) => onC(e.target.value as Cond)}>{CONDS.map((k) => <option key={k} value={k}>{L(...COND_LABEL[k])}</option>)}</select>
    return (
      <div key={n._id} className="space-y-0.5">
        {n.op === 'REPEAT' ? <>{head(<span className="flex items-center gap-1">🔁 {L('Repeat', 'كرر')} <input disabled={disabled} type="number" min={1} max={20} className="h-8 w-14 rounded border border-slate-200 px-1 text-xs" value={n.n} onChange={(e) => change(n._id, { n: Math.max(1, Math.min(20, Number(e.target.value) || 1)) } as Partial<Instr>)} /> {L('times', 'مرات')}</span>)}{box('body', L('inside', 'جوّه'))}</>
          : n.op === 'UNTIL' ? <>{head(<span className="flex flex-wrap items-center gap-1">⏳ {L('Repeat until', 'كرر لحد ما')} {condSel(n.cond, (c) => change(n._id, { cond: c } as Partial<Instr>))}</span>)}{box('body', L('inside', 'جوّه'))}</>
          : n.op === 'IF' ? <>{head(<span className="flex flex-wrap items-center gap-1">❓ {L('If', 'لو')} {condSel(n.cond, (c) => change(n._id, { cond: c } as Partial<Instr>))}</span>)}{box('then', L('then', 'يعمل'))}{box('else', L('else', 'غير كده'))}</>
          : head(<span className="flex items-center gap-2"><span className="text-lg">{MOVE_LABEL[n.op][0]}</span> {L(MOVE_LABEL[n.op][1], MOVE_LABEL[n.op][2])}</span>)}
      </div>
    )
  }
  return (
    <div className="space-y-2">
      {!disabled && (
        <div className="flex flex-wrap gap-1">
          {a.moves.map((m) => <button key={m} type="button" onClick={() => add({ op: m })} className="flex min-h-11 min-w-11 items-center gap-1 rounded-lg border border-indigo-200 bg-indigo-50 px-2 text-sm font-semibold text-indigo-800"><span className="text-lg">{MOVE_LABEL[m][0]}</span><span className="hidden sm:inline">{L(MOVE_LABEL[m][1], MOVE_LABEL[m][2])}</span></button>)}
          {a.blocks && <>
            <button type="button" onClick={() => add({ op: 'REPEAT', n: 2, body: [] })} className="min-h-11 rounded-lg border border-amber-200 bg-amber-50 px-2 text-sm font-semibold text-amber-800">🔁 {L('Repeat', 'كرر')}</button>
            <button type="button" onClick={() => add({ op: 'IF', cond: 'WALL_AHEAD', then: [], else: [] })} className="min-h-11 rounded-lg border border-amber-200 bg-amber-50 px-2 text-sm font-semibold text-amber-800">❓ {L('If', 'لو')}</button>
            <button type="button" onClick={() => add({ op: 'UNTIL', cond: 'AT_GOAL', body: [] })} className="min-h-11 rounded-lg border border-amber-200 bg-amber-50 px-2 text-sm font-semibold text-amber-800">⏳ {L('Until', 'لحد ما')}</button>
          </>}
        </div>
      )}
      {!disabled && <p className="text-[11px] text-slate-500">{slot ? L('New commands go inside the highlighted block. Tap it again to add at the end.', 'الأوامر الجديدة هتتحط جوّه البلوك المتعلّم. دوس عليه تاني علشان تضيف في الآخر.') : `${L('Tap a command to add it:', 'دوس على أمر علشان تضيفه:')} ${a.moves.map((m) => `${MOVE_LABEL[m][0]} ${L(MOVE_LABEL[m][1], MOVE_LABEL[m][2])}`).join(' · ')}`}</p>}
      <div className="max-h-56 space-y-0.5 overflow-y-auto rounded-lg bg-slate-50 p-1.5">
        {tree.length ? tree.map((n) => row(n, 0)) : <p className="p-2 text-center text-xs text-slate-400">{L('The program is empty', 'البرنامج فاضي')}</p>}
      </div>
      <p className="flex items-center justify-between text-[11px] text-slate-500"><span>{L(`${used} command(s)`, `${used} أمر`)}{a.maxCommands ? L(` of ${a.maxCommands} at most`, ` من ${a.maxCommands} بالكتير`) : ''}</span>{!disabled && tree.length > 0 && <button type="button" onClick={() => { put([]); setSlot(null) }} className="flex items-center gap-1 text-rose-600"><Trash2 className="h-3 w-3" /> {L('Clear', 'امسح الكل')}</button>}</p>
    </div>
  )
}

/** plays a run step by step (for the student to watch) */
function useRun(a: Arena) {
  const [steps, setSteps] = useState<Step[]>([])
  const [k, setK] = useState(-1)
  const [result, setResult] = useState<ReturnType<typeof runProgram> | null>(null)
  const t = useRef<ReturnType<typeof setInterval> | null>(null)
  useEffect(() => () => { if (t.current) clearInterval(t.current) }, [])
  const start = (p: Instr[]) => {
    const r = runProgram(a, p)
    setResult(null); setSteps(r.steps); setK(-1)
    if (t.current) clearInterval(t.current)
    let n = -1
    t.current = setInterval(() => { n++; setK(n); if (n >= r.steps.length - 1) { clearInterval(t.current!); setResult(r) } }, 320)
    if (!r.steps.length) setResult(r)
  }
  const reset = () => { if (t.current) clearInterval(t.current); setSteps([]); setK(-1); setResult(null) }
  const cur = k >= 0 ? steps[k] : null
  const trail = useMemo(() => new Set(steps.slice(0, k + 1).map((s) => `${s.x},${s.y}`)), [steps, k])
  const picked = useMemo(() => new Set(steps.slice(0, k + 1).flatMap((s) => (s.picked ? [s.picked] : []))), [steps, k])
  return { start, reset, cur, trail, picked, result, running: k >= 0 && !result }
}

/** the student's side of a ROBOT question: build + run (PROGRAM) or tap where it ends (PREDICT) */
export function RobotQuestion({ arena, answer, setAnswer }: { arena: unknown; answer: string | null; setAnswer: (a: string) => void }) {
  const a = useMemo(() => arenaSchema.parse(arena), [arena]) as Arena
  const [program, setProgram] = useState<Instr[]>(() => { try { return parseProgram(JSON.parse(answer ?? '[]')) } catch { return [] } })
  const run = useRun(a)
  if (a.mode === 'PREDICT') {
    const shown = withIds(parseProgram(a.program))
    const [x, y] = (answer ?? '').split(',').map(Number)
    return (
      <div className="space-y-2">
        <p className="text-xs text-slate-500">{L('Read the program, then tap the square where the robot ends.', 'اقرا البرنامج، ودوس على الخانة اللي الروبوت هيقف فيها.')}</p>
        <ProgramBuilder a={{ ...a, moves: [...MOVES], blocks: true }} program={strip(shown)} setProgram={() => undefined} disabled />
        <ArenaGrid a={a} onCell={(cx, cy) => setAnswer(`${cx},${cy}`)} mark={Number.isFinite(x) ? { x, y } : null} />
      </div>
    )
  }
  const goal = a.goal === 'COLLECT' ? L('Pick up every ⭐', 'التقط كل ⭐') : a.goal === 'FOLLOW' ? L('Follow the black line to 🏁', 'امشي على الخط الأسود لحد 🏁') : L('Reach 🏁 without hitting a wall', 'وصّل لـ 🏁 من غير ما تخبط')
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-indigo-700">{goal}</p>
      <ArenaGrid a={a} robot={run.cur ?? null} trail={run.trail} picked={run.picked} crash={run.result?.reason === 'CRASH'} />
      {run.result && <p className={`rounded-lg p-2 text-sm font-semibold ${run.result.ok ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{L(...REASON_TEXT[run.result.reason])}</p>}
      <ProgramBuilder a={a} program={program} setProgram={(p) => { setProgram(p); setAnswer(JSON.stringify(p)); run.reset() }} disabled={run.running} />
      <div className="flex gap-2">
        <button type="button" disabled={!program.length || run.running} onClick={() => run.start(program)} className="flex min-h-11 flex-1 items-center justify-center gap-1 rounded-lg border border-emerald-300 bg-emerald-50 text-sm font-semibold text-emerald-800 disabled:opacity-50">{run.running ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />} {L('Try it', 'جرّب')}</button>
        {(run.cur || run.result) && <button type="button" onClick={run.reset} className="flex min-h-11 items-center gap-1 rounded-lg border border-slate-200 px-3 text-sm"><RotateCcw className="h-4 w-4" /> {L('Back to start', 'ارجع للبداية')}</button>}
      </div>
    </div>
  )
}

// ── the editor ─────────────────────────────────────────────────────────────────────────────────────────────────
const TOOLS: [CellKind | 'START' | 'ERASE', string, string, string][] = [
  ['WALL', '🧱', 'Wall', 'حيطة'], ['GOAL', '🏁', 'Goal', 'هدف'], ['LINE', '⬛', 'Line', 'خط'], ['ITEM', '⭐', 'Thing', 'حاجة تتلم'],
  ['RED', '🟥', 'Red', 'أحمر'], ['GREEN', '🟩', 'Green', 'أخضر'], ['BLUE', '🟦', 'Blue', 'أزرق'], ['YELLOW', '🟨', 'Yellow', 'أصفر'],
  ['START', '🤖', 'Robot start', 'بداية الروبوت'], ['ERASE', '⬜', 'Erase', 'امسح'],
]
export function ArenaEditor({ value, onChange }: { value: unknown; onChange: (a: Arena) => void }) {
  const a = useMemo(() => arenaSchema.parse(value ?? {}), [value]) as Arena
  const [tool, setTool] = useState<(typeof TOOLS)[number][0]>('WALL')
  const set = (p: Partial<Arena>) => onChange({ ...a, ...p })
  const tap = (x: number, y: number) => {
    const key = `${x},${y}`
    if (tool === 'START') { set({ start: { x, y, dir: a.start.x === x && a.start.y === y ? (['N', 'E', 'S', 'W'] as const)[(['N', 'E', 'S', 'W'].indexOf(a.start.dir) + 1) % 4] : a.start.dir } }); return }
    const cells = { ...a.cells }
    if (tool === 'ERASE' || cells[key] === tool) delete cells[key]
    else cells[key] = tool
    set({ cells })
  }
  const sel = 'h-9 rounded-md border border-slate-200 bg-white px-1 text-xs'
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-2">
      <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
        <label>{L('Columns', 'عرض')} <input type="number" min={3} max={12} className={`${sel} w-full`} value={a.cols} onChange={(e) => set({ cols: Math.max(3, Math.min(12, Number(e.target.value) || 3)) })} /></label>
        <label>{L('Rows', 'طول')} <input type="number" min={3} max={12} className={`${sel} w-full`} value={a.rows} onChange={(e) => set({ rows: Math.max(3, Math.min(12, Number(e.target.value) || 3)) })} /></label>
      </div>
      <div className="flex flex-wrap gap-1">
        {TOOLS.map(([k, icon, en, ar]) => <button key={k} type="button" onClick={() => setTool(k)} className={`flex min-h-9 items-center gap-1 rounded-md border px-2 text-xs ${tool === k ? 'border-indigo-500 bg-indigo-50 font-semibold' : 'border-slate-200'}`}>{icon} {L(en, ar)}</button>)}
      </div>
      <p className="text-[11px] text-slate-500">{L('Tap squares to draw. With «Robot start», tap the robot again to turn it.', 'دوس على الخانات علشان ترسم. بـ «بداية الروبوت» دوس على الروبوت تاني علشان تلفّه.')}</p>
      <ArenaGrid a={a} onCell={tap} />
      <div className="grid grid-cols-2 gap-2 text-xs text-slate-600">
        <label>{L('Question kind', 'نوع السؤال')}
          <select className={`${sel} w-full`} value={a.mode} onChange={(e) => set({ mode: e.target.value as Arena['mode'] })}>
            <option value="PROGRAM">{L('The student programs the robot', 'الطالب يبرمج الروبوت')}</option>
            <option value="PREDICT">{L('Predict where it ends', 'توقّع هيقف فين')}</option>
          </select>
        </label>
        {a.mode === 'PROGRAM' && (
          <label>{L('Goal', 'الهدف')}
            <select className={`${sel} w-full`} value={a.goal} onChange={(e) => set({ goal: e.target.value as Arena['goal'] })}>
              <option value="REACH">{L('Reach 🏁', 'يوصل لـ 🏁')}</option>
              <option value="COLLECT">{L('Pick up every ⭐', 'يلم كل ⭐')}</option>
              <option value="FOLLOW">{L('Follow the line to 🏁', 'يمشي على الخط لـ 🏁')}</option>
            </select>
          </label>
        )}
      </div>
      {a.mode === 'PROGRAM' ? (
        <div className="space-y-1 text-xs text-slate-600">
          <p>{L('Commands the student may use:', 'الأوامر المسموحة للطالب:')}</p>
          <div className="flex flex-wrap gap-2">
            {MOVES.map((m) => <label key={m} className="flex items-center gap-1"><input type="checkbox" checked={a.moves.includes(m)} onChange={(e) => set({ moves: e.target.checked ? [...a.moves, m] : a.moves.filter((x) => x !== m) })} /> {MOVE_LABEL[m][0]} {L(MOVE_LABEL[m][1], MOVE_LABEL[m][2])}</label>)}
            <label className="flex items-center gap-1"><input type="checkbox" checked={a.blocks} onChange={(e) => set({ blocks: e.target.checked })} /> 🔁 ❓ ⏳ {L('repeat / if / until', 'كرر / لو / لحد ما')}</label>
          </div>
          <label className="flex items-center gap-2">{L('Most commands (0 = no limit)', 'أقصى عدد أوامر (0 = من غير حد)')} <input type="number" min={0} max={200} className={`${sel} w-20`} value={a.maxCommands} onChange={(e) => set({ maxCommands: Math.max(0, Math.min(200, Number(e.target.value) || 0)) })} /></label>
        </div>
      ) : (
        <div className="space-y-1 text-xs text-slate-600">
          <p>{L('The program the student reads:', 'البرنامج اللي الطالب هيقراه:')}</p>
          <ProgramBuilder a={{ ...a, moves: [...MOVES], blocks: true }} program={parseProgram(a.program)} setProgram={(p) => set({ program: p as unknown[] })} />
        </div>
      )}
    </div>
  )
}
