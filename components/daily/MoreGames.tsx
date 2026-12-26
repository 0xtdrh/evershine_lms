'use client'

/** S1913: the screens of the five newer templates (sort, cipher, balance, find the differences, robot). Taps only — no dragging, so it works on every phone. */
import { useState } from 'react'
import dynamic from 'next/dynamic'
import { L } from '@/lib/i18n/client'
import type { MoreRound } from '@/lib/daily/more-games'
import { Sym } from './Sym'

const RobotQuestion = dynamic(() => import('@/components/robot/RobotArena').then((m) => m.RobotQuestion), { ssr: false })
type P<T extends MoreRound['template']> = { round: Extract<MoreRound, { template: T }>; busy?: boolean; send: (a: unknown) => void }
const big = 'min-h-12 rounded-2xl border-2 bg-white px-3 text-lg font-bold transition active:scale-95 disabled:opacity-50'
const Done = ({ off, onClick, label }: { off: boolean; onClick: () => void; label?: string }) => <button type="button" disabled={off} onClick={onClick} className="h-12 w-full rounded-2xl bg-indigo-600 font-bold text-white disabled:opacity-40" data-testid="game-done">{label ?? L('Done', 'خلصت')}</button>

export function MoreGame({ round, busy, send }: { round: MoreRound; busy?: boolean; send: (a: unknown) => void }) {
  if (round.template === 'SORT') return <SortGame round={round} busy={busy} send={send} />
  if (round.template === 'CIPHER') return <CipherGame round={round} busy={busy} send={send} />
  if (round.template === 'BALANCE') return <BalanceGame round={round} busy={busy} send={send} />
  if (round.template === 'DIFF') return <DiffGame round={round} busy={busy} send={send} />
  return <RobotGame round={round} busy={busy} send={send} />
}

/** tap a thing, then its box; tap a thing inside a box to take it out */
function SortGame({ round, busy, send }: P<'SORT'>) {
  const [at, setAt] = useState<(number | null)[]>(() => round.items.map(() => null))
  const free = at.findIndex((x) => x === null)
  const [picked, setPicked] = useState<number | null>(null)
  const now = picked ?? (free >= 0 ? free : null)
  const put = (g: number) => { if (now === null) return; setAt((a) => a.map((x, i) => (i === now ? g : x))); setPicked(null) }
  return (
    <div className="space-y-3" data-testid="game-sort">
      <p className="text-sm text-slate-600">{L('Which box does it go in? Tap the box.', 'الحاجة دي تروح أنهي صندوق؟ دوس على الصندوق.')}</p>
      <div className="flex min-h-16 flex-wrap justify-center gap-2">{round.items.map((s, i) => at[i] === null && (
        <button key={i} type="button" onClick={() => setPicked(i)} aria-pressed={now === i} className={`${big} text-2xl ${now === i ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`} data-testid="sort-item"><Sym s={s} /></button>))}
        {free < 0 && <span className="py-4 text-sm text-emerald-700">✅ {L('All sorted — tap one to change it', 'كله في مكانه — دوس على أي حاجة تغيّرها')}</span>}</div>
      <div className={`grid gap-2 ${round.groups.length === 3 ? 'sm:grid-cols-3' : 'grid-cols-2'}`}>{round.groups.map((g, gi) => (
        <div key={gi} className="rounded-2xl border-2 border-dashed border-slate-300 bg-slate-50 p-2 text-center">
          <button type="button" disabled={now === null || busy} onClick={() => put(gi)} className="min-h-12 w-full rounded-xl bg-white font-bold shadow-sm disabled:opacity-60" data-testid={`sort-box-${gi}`}>📦 {L(g.en, g.ar)}</button>
          <div className="mt-2 flex min-h-10 flex-wrap justify-center gap-1">{round.items.map((s, i) => at[i] === gi && <button key={i} type="button" onClick={() => { setAt((a) => a.map((x, k) => (k === i ? null : x))); setPicked(i) }} className="min-h-10 rounded-lg bg-white px-2 text-lg"><Sym s={s} /></button>)}</div>
        </div>))}</div>
      <Done off={!!busy || free >= 0} onClick={() => send(at)} />
    </div>
  )
}

function CipherGame({ round, busy, send }: P<'CIPHER'>) {
  const [word, setWord] = useState<string[]>([])
  const rtl = /[؀-ۿ]/.test(round.letters.join(''))
  return (
    <div className="space-y-4" data-testid="game-cipher">
      <p className="text-sm text-slate-600">{L('Read the secret word: every sign is a letter.', 'اقرا الكلمة السرية: كل علامة بحرف.')} <b>💡 {L(round.hint.en, round.hint.ar)}</b></p>
      <div className="flex flex-wrap justify-center gap-2" dir={rtl ? 'rtl' : 'ltr'}>{round.code.map((s, i) => (
        <span key={i} className={`flex w-12 flex-col items-center rounded-xl border-2 p-1 ${i === word.length ? 'border-indigo-500' : 'border-slate-200'}`}><span className="text-2xl text-slate-700">{s}</span><span className="min-h-7 text-xl font-bold text-indigo-700">{word[i] ?? ''}</span></span>))}</div>
      <div className="flex flex-wrap justify-center gap-2 rounded-2xl bg-slate-50 p-2 text-sm" dir={rtl ? 'rtl' : 'ltr'}>{round.table.map((t) => <span key={t.sign} className="rounded-lg bg-white px-2 py-1">{t.sign} = <b>{t.letter ?? '؟'}</b></span>)}</div>
      <div className="flex flex-wrap justify-center gap-2" dir={rtl ? 'rtl' : 'ltr'}>{round.letters.map((l) => <button key={l} type="button" disabled={busy || word.length >= round.code.length} onClick={() => setWord((w) => [...w, l])} className={`${big} w-12 border-slate-200 px-0`} data-testid={`cipher-${l}`}>{l}</button>)}</div>
      <div className="flex gap-2"><button type="button" disabled={!word.length} onClick={() => setWord((w) => w.slice(0, -1))} className="h-12 flex-1 rounded-2xl border disabled:opacity-40">{L('Undo', 'رجوع')}</button><div className="flex-1"><Done off={!!busy || word.length < round.code.length} onClick={() => send(word)} /></div></div>
    </div>
  )
}

function BalanceGame({ round, busy, send }: P<'BALANCE'>) {
  const pan = (list: string[]) => <div className="flex min-h-14 flex-1 flex-wrap items-end justify-center gap-1 border-b-4 border-slate-400 pb-1 text-2xl">{list.map((s, i) => <span key={i}><Sym s={s} /></span>)}</div>
  return (
    <div className="space-y-4" data-testid="game-balance">
      {round.scales.map((s, i) => <div key={i} className="rounded-2xl bg-slate-50 p-3" dir="ltr"><div className="flex items-end gap-3">{pan(s.left)}<span className="text-2xl" aria-label={L('weighs the same as', 'نفس وزن')}>⚖️</span>{pan(s.right)}</div></div>)}
      <p className="text-center font-bold">{L('How many', 'كام')} <Sym s={round.ask.unit} /> {L('weigh the same as', 'وزنهم زي')} {round.ask.count > 1 ? <span dir="ltr">{round.ask.count} × </span> : null}<Sym s={round.ask.symbol} />{L('?', '؟')}</p>
      <div className="flex flex-wrap justify-center gap-2" dir="ltr">{round.options.map((o) => <button key={o} type="button" disabled={busy} onClick={() => send(o)} className={`${big} min-w-14 border-slate-200`} data-testid="game-option">{o}</button>)}</div>
    </div>
  )
}

function DiffGame({ round, busy, send }: P<'DIFF'>) {
  const [on, setOn] = useState<number[]>([])
  const tap = (i: number) => setOn((x) => (x.includes(i) ? x.filter((k) => k !== i) : x.length < round.count ? [...x, i] : x))
  const grid = (cells: string[], live?: boolean) => (
    <div className="grid flex-1 gap-1 rounded-2xl bg-slate-50 p-2" dir="ltr" style={{ gridTemplateColumns: `repeat(${round.cols}, minmax(0, 1fr))` }}>{cells.map((s, i) => live
      ? <button key={i} type="button" disabled={busy} aria-pressed={on.includes(i)} onClick={() => tap(i)} className={`flex aspect-square min-h-10 items-center justify-center rounded-lg text-xl ${on.includes(i) ? 'bg-amber-200 ring-2 ring-amber-500' : 'bg-white'}`} data-testid="diff-cell"><Sym s={s} /></button>
      : <span key={i} className="flex aspect-square min-h-10 items-center justify-center rounded-lg bg-white text-xl"><Sym s={s} /></span>)}</div>
  )
  return (
    <div className="space-y-3" data-testid="game-diff">
      <p className="text-sm text-slate-600">{L(`Find ${round.count} difference(s). Tap them in the second picture.`, `دوّر على ${round.count} اختلاف، ودوس عليهم في الصورة التانية.`)}</p>
      <div className="flex flex-col gap-3 sm:flex-row">{grid(round.left)}{grid(round.right, true)}</div>
      <p className="text-center text-sm font-semibold" dir="ltr">{on.length} / {round.count}</p>
      <Done off={!!busy || on.length !== round.count} onClick={() => send(on)} />
    </div>
  )
}

function RobotGame({ round, busy, send }: P<'ROBOT'>) {
  const [a, setA] = useState<string | null>(null)
  return (
    <div className="space-y-3" data-testid="game-robot">
      <RobotQuestion arena={round.arena} answer={a} setAnswer={setA} />
      <Done off={!!busy || !a || a === '[]'} onClick={() => send(a)} label={L('Send my answer', 'ابعت إجابتي')} />
    </div>
  )
}
