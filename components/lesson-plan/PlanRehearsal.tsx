'use client'

/**
 * S2748 — «practise the session» before teaching it: the same parts as the live remote, one after the other, with the exact words,
 * the safety list, the faults that may come and a grey clock. Nothing is saved and nobody is told: it is his own practice.
 */
import { useEffect, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { isTeamPart, NEED_LABEL, PART_LABEL, type LessonPlan, type PlanPart } from '@/lib/lesson-plan/rules'

type Mark = { key: string; ar: string; en: string }
const mins = (ms: number) => Math.round(ms / 60_000)

export function PlanRehearsal({ plan, title, marks, onClose }: { plan: LessonPlan; title: string; marks: Mark[]; onClose: () => void }) {
  const { pick } = useI18n()
  const [at, setAt] = useState(0)
  const [since, setSince] = useState(() => Date.now())
  const [spent, setSpent] = useState<number[]>([])
  const [ticked, setTicked] = useState<string[]>([])
  const [, beat] = useState(0)
  useEffect(() => { const t = setInterval(() => beat((n) => n + 1), 15_000); return () => clearInterval(t) }, [])
  const part = plan.parts[at] as PlanPart | undefined
  const name = (p: PlanPart) => p.title || pick(PART_LABEL[p.type][0], PART_LABEL[p.type][1])
  const next = () => { const n = [...spent]; n[at] = (n[at] ?? 0) + Date.now() - since; setSpent(n); setSince(Date.now()); setTicked([]); setAt(at + 1) }
  const back = () => { const n = [...spent]; n[at] = (n[at] ?? 0) + Date.now() - since; setSpent(n); setSince(Date.now()); setTicked([]); setAt(at - 1) }
  const waitSafety = !!part?.safety && ticked.length < plan.safety.length
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92dvh] overflow-y-auto sm:max-w-lg" data-testid="plan-rehearsal">
        <DialogHeader><DialogTitle>🎬 {L('Practise:', 'اتدرّب على:')} {title}</DialogTitle></DialogHeader>
        <p className="text-xs text-slate-500">{L('Say it out loud as if the children are here. Nothing is saved and nobody sees it.', 'اشرحها بصوت عالي كأن الأطفال قدامك. مفيش حاجة بتتسجّل ومحدش بيشوفها.')}</p>
        <div className="flex gap-1">{plan.parts.map((p, i) => <span key={p.id} className={`h-1.5 flex-1 rounded-full ${i < at ? 'bg-emerald-500' : i === at ? 'bg-indigo-600' : 'bg-slate-200'}`} />)}</div>
        {part ? (
          <div className="space-y-2 text-sm">
            <div className="flex items-start justify-between gap-2">
              <p className="text-base font-bold text-slate-900">{PART_LABEL[part.type][2]} {name(part)} <span className="text-xs font-normal text-slate-500">{pick(...NEED_LABEL[part.need])}</span></p>
              <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-slate-600">{mins((spent[at] ?? 0) + Date.now() - since)}′ / {part.minutes}′</span>
            </div>
            {part.safety && !!plan.safety.length && (
              <div className="rounded-xl bg-amber-50 p-2 text-amber-900"><p className="font-semibold">🦺 {L('Before we start', 'قبل ما نبدأ')}</p>
                {plan.safety.map((s) => <label key={s} className="flex min-h-10 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={ticked.includes(s)} onChange={() => setTicked(ticked.includes(s) ? ticked.filter((x) => x !== s) : [...ticked, s])} />{s}</label>)}</div>
            )}
            {part.teacher && <p className="whitespace-pre-wrap text-slate-800">{part.teacher}</p>}
            {part.script && <div className="rounded-xl bg-indigo-50 p-2 text-indigo-950"><p className="text-xs font-semibold">{L('Say it like this', 'قولها كده')}</p><p className="whitespace-pre-wrap">{part.script}</p></div>}
            {part.student && <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-slate-700">👧 {part.student}</p>}
            {marks.filter((m) => part.markKeys.includes(m.key)).map((m) => <p key={m.key} className="rounded-xl bg-emerald-50 p-2 text-emerald-900">✅ {L('Look for:', 'خد بالك من:')} {pick(m.en, m.ar)}</p>)}
            {part.mistakes && <p className="whitespace-pre-wrap rounded-xl bg-rose-50 p-2 text-rose-900"><b>{L('Common mistakes', 'أخطاء بتتكرر')}:</b> {part.mistakes}</p>}
            {isTeamPart(part.type) && !!plan.errors.length && (
              <details className="rounded-xl bg-slate-50 p-2 text-slate-700"><summary className="min-h-8 cursor-pointer font-semibold">🔧 {L('If something breaks', 'لو حاجة عطلت')}</summary>
                <ul className="mt-1 space-y-1">{plan.errors.map((e, i) => <li key={i}><b>{e.problem}</b>{e.cause && ` ← ${e.cause}`}{e.fix && ` ← ${e.fix}`}</li>)}</ul></details>
            )}
            <div className="flex gap-2">
              <Button variant="outline" className="min-h-11" disabled={at === 0} onClick={back}>{L('Back', 'رجوع')}</Button>
              <Button className="min-h-11 flex-1" disabled={waitSafety} onClick={next}>{at === plan.parts.length - 1 ? L('Finish', 'خلّصت') : L('Next part', 'الجزء اللي بعده')}</Button>
            </div>
          </div>
        ) : (
          <div className="space-y-2 text-sm">
            <p className="text-base font-bold text-emerald-700">👏 {L('You went through the whole session', 'مشيت على الحصة كلها')}</p>
            {plan.parts.map((p, i) => <p key={p.id} className="flex justify-between border-t border-slate-100 py-1.5"><span>{PART_LABEL[p.type][2]} {name(p)}</span><span className="text-slate-500">{mins(spent[i] ?? 0)}′ / {p.minutes}′</span></p>)}
            <div className="flex gap-2">
              <Button variant="outline" className="min-h-11 flex-1" onClick={() => { setAt(0); setSpent([]); setSince(Date.now()) }}>{L('Once more', 'مرة كمان')}</Button>
              <Button className="min-h-11 flex-1" onClick={onClose}>{L('Close', 'قفل')}</Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
