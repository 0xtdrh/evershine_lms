'use client'

/**
 * S75 (owner 29/11): the editor of an interactive video (in the VIDEO block form). Mobile first: a list of moments
 * sorted by time — question / note / chapter — each a card that opens. Problems are shown before saving.
 */

import { useState } from 'react'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { TypeFields } from './InteractiveTypeFields'
import { HintSettings } from '@/components/quizzes/QuizEngineFields'
import { arenaSchema } from '@/lib/robot/arena'
import { checkInteractive, clock, interactiveSchema, itemSchema, parseClock, type InteractiveItem, type InteractiveVideo, type QuestionType } from '@/lib/videos/interactive'
import { BookmarkPlus, CheckCircle2, ChevronDown, Circle, ListChecks, Plus, StickyNote, Trash2 } from 'lucide-react'

const uid = () => Math.random().toString(36).slice(2, 10)
const QTYPES: [QuestionType, string, string][] = [['MCQ', 'Choose one', 'اختيار واحد'], ['MULTI', 'Choose many', 'أكتر من إجابة صح'], ['TF', 'True / false', 'صح وغلط'], ['FILL', 'Fill the blank / code output', 'املا الفراغ / ناتج الكود'], ['ORDER', 'Put in order (code / steps)', 'رتّب (كود / خطوات)'], ['MATCH', 'Match pairs (wiring…)', 'وصّل (توصيل أسلاك…)'], ['HOTSPOT', 'Tap on the picture', 'دوس على المكان في الصورة'], ['FORMULA', 'Calculate (numbers per student)', 'احسب (أرقام لكل طالب)'], ['LINE', 'Find the wrong line', 'لاقي السطر الغلط'], ['ROBOT', 'Robot arena (program it / predict)', 'ساحة الروبوت (برمجه / توقّع)'], ['HTML', 'From an HTML file', 'من ملف HTML'], ['BUILD', 'Build it on the kit + photo', 'ابنيها على الكيت وصوّرها'], ['SHORT', 'Written answer', 'إجابة مكتوبة']]
/** first content when a type is chosen (so the editor never starts from an empty list) */
const starter = (t: QuestionType, i: InteractiveItem): Partial<InteractiveItem> => ({
  qtype: t,
  ...(t === 'ORDER' && i.steps.length < 2 ? { steps: [{ id: uid(), textEn: '', textAr: '' }, { id: uid(), textEn: '', textAr: '' }, { id: uid(), textEn: '', textAr: '' }] } : {}),
  ...(t === 'MATCH' && i.pairs.length < 2 ? { pairs: [0, 1].map(() => ({ id: uid(), rid: uid(), leftEn: '', leftAr: '', rightEn: '', rightAr: '' })) } : {}),
  ...(t === 'BUILD' ? { onWrong: 'CONTINUE' as const } : {}),
  ...(t === 'FORMULA' && !i.vars.length ? { vars: [{ name: 'V', min: 3, max: 12, step: 1 }] } : {}),
  ...(t === 'ROBOT' && !i.robot ? { robot: arenaSchema.parse({ cols: 6, rows: 5, cells: { '5,4': 'GOAL', '2,1': 'WALL', '2,2': 'WALL', '2,3': 'WALL' }, start: { x: 0, y: 0, dir: 'E' } }) } : {}),
})
const inp = 'h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
const area = 'min-h-[64px] w-full rounded-md border border-slate-200 bg-white p-2 text-sm'

function newItem(kind: InteractiveItem['kind'], at: number): InteractiveItem {
  return itemSchema.parse({ id: uid(), at, kind, ...(kind === 'QUESTION' ? { options: [{ id: uid(), textAr: '', correct: true }, { id: uid(), textAr: '', correct: false }] } : {}) })
}

function TimeInput({ value, onChange, label }: { value: number | null; onChange: (n: number | null) => void; label: string }) {
  const [txt, setTxt] = useState(value == null ? '' : clock(value))
  const bad = txt !== '' && parseClock(txt) == null
  return (
    <label className="block text-xs text-slate-600">{label}
      <input dir="ltr" inputMode="numeric" className={`${inp} ${bad ? 'border-rose-400' : ''}`} placeholder="1:30" value={txt} onChange={(e) => { setTxt(e.target.value); const n = parseClock(e.target.value); if (n != null || e.target.value === '') onChange(n) }} />
    </label>
  )
}

export function InteractiveEditor({ value, onChange, subjectId }: { value: unknown; onChange: (v: InteractiveVideo | null) => void; subjectId?: string }) {
  const iv: InteractiveVideo | null = value ? interactiveSchema.safeParse(value).data ?? (value as InteractiveVideo) : null
  const [open, setOpen] = useState<string | null>(null)
  if (!iv) {
    return (
      <button type="button" onClick={() => onChange(interactiveSchema.parse({ items: [] }))} className="flex min-h-11 w-full items-center justify-center gap-1 rounded-lg border border-dashed border-indigo-300 bg-indigo-50/40 text-sm font-semibold text-indigo-700">
        <ListChecks className="h-4 w-4" /> {L('Make it interactive (questions inside the video)', 'خليه فيديو تفاعلي (أسئلة جوه الفيديو)')}
      </button>
    )
  }
  const items = [...iv.items].sort((a, b) => a.at - b.at)
  const put = (items: InteractiveItem[]) => onChange({ ...iv, items })
  const patch = (id: string, p: Partial<InteractiveItem>) => put(iv.items.map((i) => (i.id === id ? { ...i, ...p } : i)))
  const add = (kind: InteractiveItem['kind']) => { const at = items.length ? items[items.length - 1].at + 30 : 30; const n = newItem(kind, at); put([...iv.items, n]); setOpen(n.id) }
  const problems = checkInteractive({ ...iv, items })
  const icon = (k: string) => (k === 'NOTE' ? <StickyNote className="h-4 w-4 text-amber-600" /> : k === 'CHAPTER' ? <BookmarkPlus className="h-4 w-4 text-slate-500" /> : <ListChecks className="h-4 w-4 text-indigo-600" />)

  return (
    <div className="space-y-2 rounded-lg border border-indigo-100 bg-indigo-50/30 p-2">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-semibold text-indigo-800">{L('Interactive video', 'فيديو تفاعلي')}</p>
        <button type="button" onClick={async () => { if (!iv.items.length || (await ask(L('Remove every question from this video?', 'تشيل كل الأسئلة من الفيديو ده؟')))) onChange(null) }} className="text-xs text-rose-600">{L('Turn off', 'إلغاء')}</button>
      </div>
      <p className="text-xs text-slate-500">{L('The video stops at each moment. Answers are checked on the server; the student never gets the right answer with the lesson. Works with a protected video, an uploaded file or YouTube.', 'الفيديو بيقف عند كل لحظة. الإجابة بتتصحح على السيرفر، والطالب عمره ما بياخد الإجابة الصح مع الدرس. بيشتغل مع الفيديو المحمي أو الملف المرفوع أو YouTube.')}</p>
      <div className="flex flex-wrap gap-3 text-xs">
        <label className="flex items-center gap-1"><input type="checkbox" checked={iv.noSkip} onChange={(e) => onChange({ ...iv, noSkip: e.target.checked })} /> {L('No skipping past a question', 'ممنوع يعدّي سؤال من غير ما يجاوب')}</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={iv.showScore} onChange={(e) => onChange({ ...iv, showScore: e.target.checked })} /> {L('Show the score at the end', 'اعرض الدرجة في الآخر')}</label>
        <label className="flex items-center gap-1"><input type="checkbox" checked={iv.showAnswer} onChange={(e) => onChange({ ...iv, showAnswer: e.target.checked })} /> {L('Show the right answer after a wrong one', 'اعرض الإجابة الصح بعد الغلط')}</label>
      </div>
      {/* owner 30/11: hints in this video */}
      <HintSettings on={iv.hintsOn !== false} keep={iv.hintKeepPct ?? 50} onChange={(p) => onChange({ ...iv, ...(p.on !== undefined ? { hintsOn: p.on } : {}), ...(p.keep !== undefined ? { hintKeepPct: p.keep } : {}) })} />

      {items.map((i) => {
        const isOpen = open === i.id
        return (
          <div key={i.id} className="rounded-lg border border-slate-200 bg-white">
            <button type="button" onClick={() => setOpen(isOpen ? null : i.id)} className="flex min-h-11 w-full items-center gap-2 px-2 text-start text-sm">
              <span dir="ltr" className="w-12 shrink-0 text-xs font-semibold text-slate-500">{clock(i.at)}</span>
              {icon(i.kind)}
              <span className="min-w-0 flex-1 truncate">{i.textAr || i.textEn || <span className="text-slate-400">{L('(empty)', '(فاضي)')}</span>}</span>
              <ChevronDown className={`h-4 w-4 shrink-0 text-slate-400 transition ${isOpen ? 'rotate-180' : ''}`} />
            </button>
            {isOpen && (
              <div className="space-y-2 border-t border-slate-100 p-2">
                <div className="grid grid-cols-2 gap-2">
                  <TimeInput label={L('At (min:sec)', 'عند (دقيقة:ثانية)')} value={i.at} onChange={(n) => n != null && patch(i.id, { at: n })} />
                  {i.kind === 'QUESTION' && (
                    <label className="block text-xs text-slate-600">{L('Type', 'النوع')}
                      <select className={inp} value={i.qtype} onChange={(e) => patch(i.id, starter(e.target.value as QuestionType, i))}>{QTYPES.map(([k, en, ar]) => <option key={k} value={k}>{L(en, ar)}</option>)}</select>
                    </label>
                  )}
                </div>
                <textarea dir="rtl" className={area} placeholder={i.kind === 'QUESTION' ? 'السؤال' : i.kind === 'NOTE' ? 'الملحوظة' : 'اسم الفصل'} value={i.textAr} onChange={(e) => patch(i.id, { textAr: e.target.value })} />
                <input dir="ltr" className={inp} placeholder={L('In English (optional)', 'بالإنجليزي (اختياري)')} value={i.textEn} onChange={(e) => patch(i.id, { textEn: e.target.value })} />
                {i.kind === 'NOTE' && <input dir="ltr" className={inp} placeholder="https://… (اختياري)" value={i.link} onChange={(e) => patch(i.id, { link: e.target.value })} />}
                {i.kind === 'QUESTION' && <>
                  {(i.qtype === 'MCQ' || i.qtype === 'MULTI') && (
                    <div className="space-y-1">
                      <p className="text-xs text-slate-500">{L('Choices — tap the circle of the right one', 'الاختيارات — دوس الدايرة جنب الصح')}</p>
                      {i.options.map((o) => (
                        <div key={o.id} className="flex items-center gap-1">
                          <button type="button" aria-label={L('Right answer', 'إجابة صح')} onClick={() => patch(i.id, { options: i.options.map((x) => (x.id === o.id ? { ...x, correct: !x.correct } : i.qtype === 'MCQ' ? { ...x, correct: false } : x)) })} className="flex h-10 w-10 shrink-0 items-center justify-center">{o.correct ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Circle className="h-5 w-5 text-slate-300" />}</button>
                          <input dir="auto" className={inp} value={o.textAr || o.textEn} onChange={(e) => patch(i.id, { options: i.options.map((x) => (x.id === o.id ? { ...x, textAr: e.target.value, textEn: '' } : x)) })} />
                          <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => patch(i.id, { options: i.options.filter((x) => x.id !== o.id) })} className="flex h-10 w-8 shrink-0 items-center justify-center text-slate-400"><Trash2 className="h-4 w-4" /></button>
                        </div>
                      ))}
                      {i.options.length < 8 && <button type="button" onClick={() => patch(i.id, { options: [...i.options, { id: uid(), textEn: '', textAr: '', correct: false }] })} className="flex items-center gap-1 text-xs text-indigo-700"><Plus className="h-3.5 w-3.5" /> {L('Choice', 'اختيار')}</button>}
                    </div>
                  )}
                  {i.qtype === 'TF' && (
                    <div className="flex gap-2 text-sm">{([[true, 'True', 'صح'], [false, 'False', 'غلط']] as const).map(([v, en, ar]) => <button key={en} type="button" onClick={() => patch(i.id, { truth: v })} className={`min-h-10 flex-1 rounded-md border ${i.truth === v ? 'border-emerald-500 bg-emerald-50 font-semibold text-emerald-800' : 'border-slate-200'}`}>{L(`Right answer: ${en}`, `الإجابة: ${ar}`)}</button>)}</div>
                  )}
                  {i.qtype === 'FILL' && (
                    <label className="block text-xs text-slate-600">{L('Right answers (separate with ،)', 'الإجابات الصح (افصل بينهم بـ ،)')}
                      <input dir="auto" className={inp} value={i.accepted.join('، ')} onChange={(e) => patch(i.id, { accepted: e.target.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean).slice(0, 10) })} />
                    </label>
                  )}
                  {/* S104 / S106: the general engines (code, order, match, picture, formula, wrong line) + the hint */}
                  <TypeFields i={i} patch={(p) => patch(i.id, p)} subjectId={subjectId} />
                  {i.qtype === 'BUILD' && <p className="text-xs text-slate-500">{L('The student builds it on the kit and sends a photo (kit only, no faces); the instructor approves it in «Homework → Build photos» and then the points count. The video goes on after sending.', 'الطالب بيبني على الكيت ويبعت صورة (الكيت بس، من غير وشوش)، والمدرب بيوافق عليها من «الواجبات ← صور البنا» وساعتها الدرجة بتتحسب. الفيديو بيكمل بعد ما يبعت.')}</p>}
                  {i.qtype === 'SHORT' && <p className="text-xs text-slate-500">{L('Not graded automatically: the instructor reads it in the results.', 'مش بتتصحح أوتوماتيك: المدرب بيقراها في النتايج.')}</p>}
                  <div className="grid grid-cols-2 gap-2">
                    {i.qtype !== 'SHORT' && <label className="block text-xs text-slate-600">{L('Points', 'الدرجة')}<input type="number" min={0} max={100} className={inp} value={i.points} onChange={(e) => patch(i.id, { points: Math.max(0, Math.min(100, Number(e.target.value) || 0)) })} /></label>}
                    {i.qtype !== 'SHORT' && (
                      <label className="block text-xs text-slate-600">{L('If wrong', 'لو غلط')}
                        <select className={inp} value={i.onWrong} onChange={(e) => patch(i.id, { onWrong: e.target.value as InteractiveItem['onWrong'], ...(e.target.value === 'REWIND' && i.rewindTo == null ? { rewindTo: Math.max(0, i.at - 30) } : {}) })}>
                          <option value="RETRY">{L('Try again', 'يجرّب تاني')}</option>
                          <option value="REWIND">{L('Go back and watch again', 'يرجع يتفرج تاني')}</option>
                          <option value="CONTINUE">{L('Go on', 'يكمّل')}</option>
                        </select>
                      </label>
                    )}
                  </div>
                  {i.onWrong === 'REWIND' && i.qtype !== 'SHORT' && <TimeInput label={L('Go back to (min:sec)', 'يرجع لـ (دقيقة:ثانية)')} value={i.rewindTo} onChange={(n) => patch(i.id, { rewindTo: n })} />}
                  <label className="flex items-center gap-2 text-xs"><input type="checkbox" checked={i.required} onChange={(e) => patch(i.id, { required: e.target.checked })} /> {L('Must be answered', 'لازم يتجاوب')}</label>
                  <textarea dir="rtl" className={area} placeholder={L('Why (shown after the answer, optional)', 'الشرح (بيظهر بعد الإجابة، اختياري)')} value={i.explainAr} onChange={(e) => patch(i.id, { explainAr: e.target.value })} />
                </>}
                <button type="button" onClick={() => put(iv.items.filter((x) => x.id !== i.id))} className="flex items-center gap-1 text-xs text-rose-600"><Trash2 className="h-3.5 w-3.5" /> {L('Delete', 'امسح')}</button>
              </div>
            )}
          </div>
        )
      })}

      <div className="grid grid-cols-3 gap-1">
        <button type="button" onClick={() => add('QUESTION')} className="flex min-h-10 items-center justify-center gap-1 rounded-md border border-indigo-200 bg-white text-xs font-semibold text-indigo-700"><Plus className="h-3.5 w-3.5" /> {L('Question', 'سؤال')}</button>
        <button type="button" onClick={() => add('NOTE')} className="flex min-h-10 items-center justify-center gap-1 rounded-md border border-amber-200 bg-white text-xs font-semibold text-amber-700"><Plus className="h-3.5 w-3.5" /> {L('Note', 'ملحوظة')}</button>
        <button type="button" onClick={() => add('CHAPTER')} className="flex min-h-10 items-center justify-center gap-1 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-700"><Plus className="h-3.5 w-3.5" /> {L('Chapter', 'فصل')}</button>
      </div>
      {problems.length > 0 && <ul className="space-y-0.5 rounded-md bg-amber-50 p-2 text-[11px] text-amber-800">{problems.map((p) => { const [head, rest] = p.split(': '); const [en, ar] = (rest ?? '').split(' · '); return <li key={p}>• {head}: {ar ? L(en, ar) : rest}</li> })}</ul>}
    </div>
  )
}
