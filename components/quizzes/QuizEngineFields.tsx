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
import { Lightbulb } from 'lucide-react'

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
  return (
    <label className="block text-xs text-slate-600"><span className="flex items-center gap-1"><Lightbulb className="h-3.5 w-3.5 text-amber-500" /> {L('Hint (optional — using it halves the points)', 'تلميح (اختياري — لو استخدمه الدرجة بتبقى النص)')}</span>
      <input dir="auto" className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={q.hintAr || q.hintEn || ''} onChange={(e) => set({ hintAr: e.target.value, hintEn: '' })} />
    </label>
  )
}
