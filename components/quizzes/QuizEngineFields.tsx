'use client'

/**
 * S104 / S106 / S107 (owner 30/11): the editor fields of the general engines inside a quiz question — the same fields as
 * the interactive video (one place to fix), through a small adapter (quiz `correct` ↔ video `accepted`).
 */

import { L } from '@/lib/i18n/client'
import { itemSchema, type InteractiveItem } from '@/lib/videos/interactive'
import { FormulaField, HotspotField, HtmlField, QuestionImageField } from '@/components/videos/InteractiveTypeFields'
import { ArenaEditor } from '@/components/robot/RobotArena'
import type { Q } from './QuestionEditor'
import { Info, Lightbulb } from 'lucide-react'

export function QuizEngineFields({ q, set }: { q: Q; set: (p: Partial<Q>) => void }) {
  const item = itemSchema.parse({
    id: q.id, at: 0, kind: 'QUESTION', qtype: q.type, textEn: q.textEn, textAr: q.textAr, points: q.points,
    formula: q.formula ?? '', vars: q.vars ?? [], tolerancePct: q.tolerancePct ?? 1, unit: q.unit ?? '', image: q.image ?? '', zones: q.zones ?? [],
    robot: q.robot ?? null, htmlFile: q.htmlFile ?? null, htmlRule: q.htmlRule ?? 'KEY', htmlNumber: q.htmlNumber ?? null, htmlHeight: q.htmlHeight ?? 380,
    accepted: q.correct.map(String).filter(Boolean).slice(0, 10),
  }) as InteractiveItem
  const patch = (p: Partial<InteractiveItem>) => {
    const { accepted, ...rest } = p
    set({ ...(rest as Partial<Q>), ...(accepted ? { correct: accepted } : {}) })
  }
  return (
    <div className="space-y-2">
      {q.type === 'FORMULA' && <FormulaField i={item} patch={patch} />}
      {q.type === 'HOTSPOT' && <HotspotField i={item} patch={patch} />}
      {q.type === 'ROBOT' && <ArenaEditor value={item.robot} onChange={(robot) => set({ robot })} />}
      {q.type === 'HTML' && <HtmlField i={item} patch={patch} />}
    </div>
  )
}

/** batch 3: a picture with any quiz / homework question (upload or link) */
export function QuizImageField({ q, set }: { q: Q; set: (p: Partial<Q>) => void }) {
  return <QuestionImageField value={q.image ?? ''} onChange={(image) => set({ image })} />
}

/** the hint of any quiz question (asking for it during the try halves the question) */
export function QuizHintField({ q, set }: { q: Q; set: (p: Partial<Q>) => void }) {
  return <HintFields text={q.hintAr || q.hintEn || ''} off={!!q.hintOff} keep={q.hintKeepPct ?? null} onChange={(p) => set({ ...(p.text !== undefined ? { hintAr: p.text, hintEn: '' } : {}), ...(p.off !== undefined ? { hintOff: p.off } : {}), ...(p.keep !== undefined ? { hintKeepPct: p.keep } : {}) })} />
}

/** S493 (owner 8/12): an OPTIONAL «why» shown to the student with the right answer (when the answers are shown) */
export function QuizExplainField({ q, set }: { q: Q; set: (p: Partial<Q>) => void }) {
  return (
    <label className="block space-y-1 rounded-md bg-sky-50/40 p-2 text-xs text-slate-600">
      <span className="flex items-center gap-1"><Info className="h-3.5 w-3.5 text-sky-500" /> {L('Why is this the answer? (optional)', 'ليه دي الإجابة؟ (اختياري)')}</span>
      <textarea dir="auto" rows={2} maxLength={1000} className="w-full rounded-md border border-slate-200 bg-white px-2 py-1 text-sm" value={q.explainAr || q.explainEn || ''} onChange={(e) => set({ explainAr: e.target.value, explainEn: '' })} placeholder={L('Shown after the answers are shown, never during the quiz', 'بيظهر للطالب مع الإجابة الصح بس، مش أثناء الامتحان')} />
    </label>
  )
}

/** owner 30/11: the hint of one question — its text, «off for this question», and its own % (empty = the quiz / video's) */
export function HintFields({ text, off, keep, onChange }: { text: string; off: boolean; keep: number | null; onChange: (p: { text?: string; off?: boolean; keep?: number | null }) => void }) {
  return (
    <div className="space-y-1 rounded-md bg-amber-50/40 p-2">
      <label className="block text-xs text-slate-600"><span className="flex items-center gap-1"><Lightbulb className="h-3.5 w-3.5 text-amber-500" /> {L('Hint (optional)', 'تلميح (اختياري)')}</span>
        <input dir="auto" disabled={off} className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm disabled:opacity-50" value={text} onChange={(e) => onChange({ text: e.target.value })} />
      </label>
      <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
        <label className="flex items-center gap-1"><input type="checkbox" checked={off} onChange={(e) => onChange({ off: e.target.checked })} /> {L('No hint for this question', 'اقفل التلميح للسؤال ده')}</label>
        {!off && text && (
          <label className="flex items-center gap-1">{L('Counts', 'بيتحسب بـ')}
            <input type="number" min={0} max={100} placeholder={L('default', 'العام')} className="h-8 w-20 rounded-md border border-slate-200 bg-white px-1" value={keep ?? ''} onChange={(e) => onChange({ keep: e.target.value === '' ? null : Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} />
            {L('% of its points after the hint (empty = the general setting)', '% من درجته بعد التلميح (فاضي = الإعداد العام)')}
          </label>
        )}
      </div>
    </div>
  )
}

/** owner 30/11: the hint settings of a whole quiz / video */
export function HintSettings({ on, keep, onChange }: { on: boolean; keep: number; onChange: (p: { on?: boolean; keep?: number }) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
      <label className="flex items-center gap-1"><input type="checkbox" checked={on} onChange={(e) => onChange({ on: e.target.checked })} /> <Lightbulb className="h-3.5 w-3.5 text-amber-500" /> {L('Hints allowed', 'التلميحات مسموحة')}</label>
      {on && (
        <label className="flex items-center gap-1">{L('A question with its hint counts', 'السؤال بعد التلميح بيتحسب بـ')}
          <input type="number" min={0} max={100} className="h-8 w-16 rounded-md border border-slate-200 bg-white px-1" value={keep} onChange={(e) => onChange({ keep: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} /> %
        </label>
      )}
    </div>
  )
}
