'use client'

/**
 * N1: one player for the 5 templates — the child's game and the maker's preview use the same screen. It only collects the
 * answer; grading is on the server. Big tap targets (phones, young children).
 */
import { useEffect, useMemo, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import type { Round } from '@/lib/daily/rules'

const btn = 'min-h-12 min-w-12 rounded-2xl border-2 border-slate-200 bg-white px-3 text-lg font-bold transition active:scale-95 disabled:opacity-50'

export function GamePlayer({ round, busy, onAnswer }: { round: Round; busy?: boolean; onAnswer: (answer: unknown, ms: number) => void }) {
  useI18n()
  const [start] = useState(() => Date.now())
  const send = (a: unknown) => onAnswer(a, Date.now() - start)
  if (round.template === 'ORDER') return <OrderGame round={round} busy={busy} send={send} />
  if (round.template === 'PATTERN') return (
    <div className="space-y-4" data-testid="game-pattern">
      <p className="text-sm text-slate-600">{L('What comes next?', 'إيه اللي بعده؟')}</p>
      <div className="flex flex-wrap items-center gap-2 text-2xl" dir="ltr">{round.shown.map((s, i) => <span key={i} className="rounded-xl bg-slate-100 px-3 py-2">{s}</span>)}<span className="rounded-xl border-2 border-dashed border-indigo-300 px-3 py-2">❓</span></div>
      <div className="flex flex-wrap gap-2">{round.options.map((o) => <button key={o} type="button" disabled={busy} onClick={() => send(o)} className={btn} data-testid="game-option">{o}</button>)}</div>
    </div>
  )
  if (round.template === 'ODD_ONE') return (
    <div className="space-y-4" data-testid="game-odd">
      <p className="text-sm text-slate-600">{L('Which one does not belong?', 'مين فيهم مش زي الباقي؟')}</p>
      <div className="grid grid-cols-2 gap-2">{round.items.map((o) => <button key={o} type="button" disabled={busy} onClick={() => send(o)} className={`${btn} min-h-16`} data-testid="game-option">{o}</button>)}</div>
    </div>
  )
  if (round.template === 'MAZE') return <MazeGame round={round} busy={busy} send={send} />
  return <MemoryGame round={round} busy={busy} send={send} />
}

function OrderGame({ round, busy, send }: { round: Extract<Round, { template: 'ORDER' }>; busy?: boolean; send: (a: unknown) => void }) {
  const [list, setList] = useState(round.items)
  const move = (i: number, d: number) => setList((l) => { const n = [...l]; const j = i + d; if (j < 0 || j >= n.length) return l; [n[i], n[j]] = [n[j], n[i]]; return n })
  return (
    <div className="space-y-3" data-testid="game-order">
      <p className="text-sm text-slate-600">{L('Put the steps in the right order', 'رتّب الخطوات صح')}</p>
      <ol className="space-y-2">{list.map((it, i) => (
        <li key={it.id} className="flex items-center gap-2 rounded-2xl border bg-white p-2">
          <span className="w-6 text-center font-bold text-indigo-600">{i + 1}</span>
          <span className="flex-1">{L(it.text.en, it.text.ar)}</span>
          <button type="button" aria-label={L('Up', 'لفوق')} onClick={() => move(i, -1)} className="h-10 w-10 rounded-xl border">▲</button>
          <button type="button" aria-label={L('Down', 'لتحت')} onClick={() => move(i, 1)} className="h-10 w-10 rounded-xl border">▼</button>
        </li>))}</ol>
      <button type="button" disabled={busy} onClick={() => send(list.map((x) => x.id))} className="h-12 w-full rounded-2xl bg-indigo-600 font-bold text-white" data-testid="game-done">{L('Done', 'خلصت')}</button>
    </div>
  )
}

const ARROWS: [string, string, string][] = [['U', '⬆️', 'Up'], ['L', '⬅️', 'Left'], ['R', '➡️', 'Right'], ['D', '⬇️', 'Down']]
function MazeGame({ round, busy, send }: { round: Extract<Round, { template: 'MAZE' }>; busy?: boolean; send: (a: unknown) => void }) {
  const [moves, setMoves] = useState('')
  const walls = useMemo(() => new Set(round.walls.map(([x, y]) => `${x},${y}`)), [round.walls])
  const path = useMemo(() => {
    const cells = [`${round.start[0]},${round.start[1]}`]; let [x, y] = round.start
    for (const c of moves) { const d = { U: [0, -1], D: [0, 1], L: [-1, 0], R: [1, 0] }[c as 'U']!; x += d[0]; y += d[1]; cells.push(`${x},${y}`) }
    return cells
  }, [moves, round.start])
  const at = path[path.length - 1]
  return (
    <div className="space-y-3" data-testid="game-maze">
      <p className="text-sm text-slate-600">{L(`Take the robot to the flag (${round.maxMoves} moves at most)`, `ودّي الروبوت للعلم (${round.maxMoves} حركة بالكتير)`)}</p>
      <div className="mx-auto grid w-full max-w-xs gap-0.5" style={{ gridTemplateColumns: `repeat(${round.size}, minmax(0, 1fr))` }} dir="ltr">
        {Array.from({ length: round.size * round.size }, (_, i) => {
          const k = `${i % round.size},${Math.floor(i / round.size)}`
          const goal = k === `${round.goal[0]},${round.goal[1]}`
          return <div key={k} className={`flex aspect-square items-center justify-center rounded text-sm ${walls.has(k) ? 'bg-slate-700' : path.includes(k) ? 'bg-indigo-100' : 'bg-slate-100'}`}>{k === at ? '🤖' : goal ? '🏁' : ''}</div>
        })}
      </div>
      <div className="flex justify-center gap-2" dir="ltr">{ARROWS.map(([c, icon, en]) => <button key={c} type="button" aria-label={en} disabled={busy || moves.length >= round.maxMoves} onClick={() => setMoves((m) => m + c)} className={btn} data-testid={`maze-${c}`}>{icon}</button>)}</div>
      <div className="flex gap-2">
        <button type="button" onClick={() => setMoves((m) => m.slice(0, -1))} className="h-12 flex-1 rounded-2xl border">{L('Undo', 'رجوع')}</button>
        <button type="button" disabled={busy || !moves} onClick={() => send(moves)} className="h-12 flex-1 rounded-2xl bg-indigo-600 font-bold text-white" data-testid="game-done">{L('Go!', 'يلّا!')}</button>
      </div>
    </div>
  )
}

function MemoryGame({ round, busy, send }: { round: Extract<Round, { template: 'MEMORY' }>; busy?: boolean; send: (a: unknown) => void }) {
  const [hidden, setHidden] = useState(false)
  const [picked, setPicked] = useState<string[]>([])
  useEffect(() => { const t = setTimeout(() => setHidden(true), round.showSeconds * 1000); return () => clearTimeout(t) }, [round.showSeconds])
  return (
    <div className="space-y-4" data-testid="game-memory">
      <p className="text-sm text-slate-600">{hidden ? L('Tap them in the same order', 'دوس عليهم بنفس الترتيب') : L('Remember the order!', 'افتكر الترتيب!')}</p>
      <div className="flex min-h-14 flex-wrap gap-2 text-3xl" dir="ltr">{(hidden ? picked : round.sequence).map((s, i) => <span key={i} className="rounded-xl bg-slate-100 px-2 py-1">{s}</span>)}</div>
      {hidden && <>
        <div className="flex flex-wrap gap-2">{round.options.map((o) => <button key={o} type="button" disabled={busy || picked.length >= round.sequence.length} onClick={() => setPicked((p) => [...p, o])} className={`${btn} text-2xl`} data-testid="game-option">{o}</button>)}</div>
        <div className="flex gap-2">
          <button type="button" onClick={() => setPicked((p) => p.slice(0, -1))} className="h-12 flex-1 rounded-2xl border">{L('Undo', 'رجوع')}</button>
          <button type="button" disabled={busy || picked.length !== round.sequence.length} onClick={() => send(picked)} className="h-12 flex-1 rounded-2xl bg-indigo-600 font-bold text-white" data-testid="game-done">{L('Done', 'خلصت')}</button>
        </div>
      </>}
    </div>
  )
}
