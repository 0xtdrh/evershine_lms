'use client'

/**
 * S104 / S106 (owner 30/11): what the student answers with, for the general question engines — code shown with the
 * question (tap a line for «the wrong line»), put in order (up / down, works on a phone), match (a choice per item),
 * tap on a picture, and a number with its unit. Nothing here knows the right answer: the server grades it.
 */

import { useRef } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { ArrowDown, ArrowUp, MapPin } from 'lucide-react'
import { RobotQuestion } from '@/components/robot/RobotArena'

type Txt = { id: string; textEn: string; textAr: string }
export type QItem = { id: string; qtype?: string; code?: string; codeLang?: string; steps?: Txt[]; left?: Txt[]; right?: Txt[]; image?: string; unit?: string; robot?: unknown }
export type QAnswer = string | string[] | boolean | null

/** the starting answer of a type (order = the mixed list as given) */
export function initialAnswer(i: QItem): QAnswer {
  if (i.qtype === 'MULTI' || i.qtype === 'MATCH') return []
  if (i.qtype === 'ORDER') return (i.steps ?? []).map((s) => s.id)
  return null
}

export function CodeView({ code, lang, pickLine, picked }: { code: string; lang?: string; pickLine?: (n: number) => void; picked?: number | null }) {
  return (
    <div dir="ltr" className="max-h-64 overflow-auto rounded-lg bg-slate-900 p-2 font-mono text-xs leading-relaxed text-slate-100" aria-label={lang}>
      {code.split('\n').map((l, k) => {
        const on = picked === k + 1
        const inner = <><span className="w-6 shrink-0 select-none text-end text-slate-500">{k + 1}</span><span className="whitespace-pre">{l || ' '}</span></>
        return pickLine
          ? <button key={k} type="button" onClick={() => pickLine(k + 1)} className={`flex min-h-8 w-full items-center gap-2 rounded px-1 text-start ${on ? 'bg-amber-400 text-slate-900' : 'hover:bg-slate-800'}`}>{inner}</button>
          : <div key={k} className="flex gap-2 px-1">{inner}</div>
      })}
    </div>
  )
}

export function QuestionInputs({ i, answer, setAnswer, onEnter }: { i: QItem; answer: QAnswer; setAnswer: (a: QAnswer) => void; onEnter: () => void }) {
  const { pick } = useI18n()
  const t = (x: Txt) => pick(x.textEn, x.textAr) || x.textEn || x.textAr
  const img = useRef<HTMLDivElement>(null)
  const list = Array.isArray(answer) ? answer : []

  if (i.qtype === 'LINE') return (
    <div className="space-y-1">
      <p className="text-xs text-slate-500">{L('Tap the line that has the mistake', 'دوس على السطر اللي فيه الغلطة')}</p>
      <CodeView code={i.code ?? ''} lang={i.codeLang} picked={typeof answer === 'string' ? Number(answer) : null} pickLine={(n) => setAnswer(String(n))} />
    </div>
  )
  if (i.qtype === 'ORDER') {
    const steps = i.steps ?? []
    const order = list.length === steps.length ? list : steps.map((s) => s.id)
    const move = (k: number, d: number) => { const o = [...order]; const [x] = o.splice(k, 1); o.splice(k + d, 0, x); setAnswer(o) }
    return (
      <div className="space-y-1">
        <p className="text-xs text-slate-500">{L('Put them in the right order', 'رتّبهم بالترتيب الصح')}</p>
        {order.map((id, k) => {
          const s = steps.find((x) => x.id === id)
          return (
            <div key={id} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1">
              <span className="w-6 text-center text-sm font-bold text-indigo-600">{k + 1}</span>
              <span dir="auto" className={`min-w-0 flex-1 text-sm ${i.code !== undefined || /[{}();]/.test(s ? t(s) : '') ? 'font-mono' : ''}`}>{s ? t(s) : ''}</span>
              <button type="button" disabled={k === 0} onClick={() => move(k, -1)} className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-50 disabled:opacity-30" aria-label={L('Up', 'لفوق')}><ArrowUp className="h-4 w-4" /></button>
              <button type="button" disabled={k === order.length - 1} onClick={() => move(k, 1)} className="flex h-10 w-10 items-center justify-center rounded-md bg-slate-50 disabled:opacity-30" aria-label={L('Down', 'لتحت')}><ArrowDown className="h-4 w-4" /></button>
            </div>
          )
        })}
      </div>
    )
  }
  if (i.qtype === 'MATCH') {
    const chosen = new Map(list.map((x) => String(x).split(':') as [string, string]))
    const set = (leftId: string, rid: string) => { const m = new Map(chosen); if (rid) m.set(leftId, rid); else m.delete(leftId); setAnswer([...m].map(([a, b]) => `${a}:${b}`)) }
    return (
      <div className="space-y-2">
        <p className="text-xs text-slate-500">{L('Choose what goes with each one', 'اختار اللي يناسب كل واحد')}</p>
        {(i.left ?? []).map((l) => (
          <label key={l.id} className="grid grid-cols-[1fr_auto_1fr] items-center gap-2 text-sm">
            <span dir="auto" className="font-semibold">{t(l)}</span><span className="text-slate-400">↔</span>
            <select className="h-11 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm" value={chosen.get(l.id) ?? ''} onChange={(e) => set(l.id, e.target.value)}>
              <option value="">—</option>
              {(i.right ?? []).map((r) => <option key={r.id} value={r.id}>{t(r)}</option>)}
            </select>
          </label>
        ))}
      </div>
    )
  }
  if (i.qtype === 'HOTSPOT') {
    const [x, y] = typeof answer === 'string' ? answer.split(',').map(Number) : [NaN, NaN]
    const tap = (e: React.MouseEvent) => { const r = img.current!.getBoundingClientRect(); setAnswer(`${(((e.clientX - r.left) / r.width) * 100).toFixed(1)},${(((e.clientY - r.top) / r.height) * 100).toFixed(1)}`) }
    return (
      <div className="space-y-1">
        <p className="text-xs text-slate-500">{L('Tap the right place on the picture', 'دوس على المكان الصح في الصورة')}</p>
        <div ref={img} onClick={tap} className="relative cursor-crosshair overflow-hidden rounded-lg border border-slate-200">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={i.image} alt="" className="block max-h-[45dvh] w-full select-none object-contain" draggable={false} />
          {Number.isFinite(x) && <MapPin className="absolute h-7 w-7 -translate-x-1/2 -translate-y-full fill-rose-500 text-white drop-shadow" style={{ left: `${x}%`, top: `${y}%` }} />}
        </div>
      </div>
    )
  }
  // S106 (1): the robot arena — build a program and watch it run, or predict where it ends
  if (i.qtype === 'ROBOT' && i.robot) return <RobotQuestion arena={i.robot} answer={typeof answer === 'string' ? answer : null} setAnswer={(a) => setAnswer(a)} />
  if (i.qtype === 'FORMULA') return (
    <div className="flex items-center gap-2">
      <input dir="ltr" inputMode="decimal" className="h-11 min-w-0 flex-1 rounded-lg border border-slate-300 px-3 text-sm" placeholder={L('Your answer (a number)', 'إجابتك (رقم)')} value={typeof answer === 'string' ? answer : ''} onChange={(e) => setAnswer(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter') onEnter() }} />
      {i.unit && <span className="text-sm font-semibold text-slate-600" dir="ltr">{i.unit}</span>}
    </div>
  )
  return null
}
