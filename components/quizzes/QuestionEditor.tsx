'use client'

/** LMS L4: author form of one quiz question (any type), used in the quiz block editor and the question bank. */

import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Plus, Trash2 } from 'lucide-react'
import { CodeBlock } from './CodeBlock'
import { SkillPicker } from '@/components/curriculum/SkillPicker'
import { L } from '@/lib/i18n/client'
import { QuizEngineFields, QuizExplainField, QuizHintField, QuizImageField } from './QuizEngineFields'

export type Q = {
  id: string; type: string; textEn: string; textAr: string; points: number; code?: string; language?: string; starter?: string
  options: { id: string; textEn: string; textAr: string; code?: string }[]; correct: (string | number)[]; tolerance?: number
  items: { id: string; textEn: string; textAr: string }[]; pairs: { id: string; left: string; right: string }[]
  tests: { id: string; input: string; expected: string; points: number; hidden?: boolean }[]
  skillIds?: string[]
  // S104 / S106 / S107: the general engines (same fields as the interactive video)
  formula?: string; vars?: { name: string; min: number; max: number; step: number }[]; tolerancePct?: number; unit?: string
  image?: string; zones?: { x: number; y: number; w: number; h: number }[]; robot?: unknown
  htmlFile?: { fileId: string; name: string } | null; htmlRule?: 'KEY' | 'TEXT' | 'NUMBER'; htmlNumber?: number | null; htmlHeight?: number
  hintEn?: string; hintAr?: string; hintOff?: boolean; hintKeepPct?: number | null
  explainEn?: string; explainAr?: string
}

export const TYPE_LABELS: Record<string, string> = {
  SINGLE: 'One correct choice', MULTI: 'Several correct choices', TRUE_FALSE: 'True / false', NUMBER: 'Number', SHORT: 'Short answer',
  PICTURE: 'Picture choice (young children)', ORDER: 'Put in order', MATCH: 'Match pairs',
  CODE_OUTPUT: 'Code: what does it print?', CODE_VALUE: 'Code: value of a variable at the end', FIND_BUG: 'Code: find the line with the mistake',
  FILL_BLANK: 'Code: fill the blank(s) ___', PARSONS: 'Code: put the lines in order', CHOOSE_CODE: 'Code: choose the right code',
  MATCH_CODE: 'Code: match code ↔ output', ERROR_MEANING: 'Code: what does the error mean?', WRITE_CODE: 'Code: write it (tests, instructor confirms)',
  FORMULA: 'Calculate (numbers per student)', HOTSPOT: 'Tap on the picture', ROBOT: 'Robot arena (program it / predict)', HTML: 'From an HTML file',
}
const TYPE_AR: Record<string, string> = {
  SINGLE: 'اختيار واحد صح', MULTI: 'أكتر من اختيار صح', TRUE_FALSE: 'صح / خطأ', NUMBER: 'رقم', SHORT: 'إجابة قصيرة',
  PICTURE: 'اختيار صورة (للصغيرين)', ORDER: 'رتّب', MATCH: 'وصّل',
  CODE_OUTPUT: 'كود: بيطبع إيه؟', CODE_VALUE: 'كود: قيمة المتغير في الآخر', FIND_BUG: 'كود: لاقي السطر اللي فيه الغلطة',
  FILL_BLANK: 'كود: كمّل الفراغ ___', PARSONS: 'كود: رتّب السطور', CHOOSE_CODE: 'كود: اختار الكود الصح',
  MATCH_CODE: 'كود: وصّل الكود بالناتج', ERROR_MEANING: 'كود: رسالة الخطأ معناها إيه؟', WRITE_CODE: 'كود: اكتبه (اختبارات، المدرب يأكّد)',
  FORMULA: 'احسب (أرقام لكل طالب)', HOTSPOT: 'دوس على المكان في الصورة', ROBOT: 'ساحة الروبوت (برمجه / توقّع)', HTML: 'من ملف HTML',
}
/** Question type name in the page language. */
export const typeLabel = (t: string) => L(TYPE_LABELS[t] ?? t, TYPE_AR[t] ?? TYPE_LABELS[t] ?? t)
const uid = () => Math.random().toString(36).slice(2, 10)
const area = 'w-full rounded-md border border-slate-200 bg-white p-2 text-xs'
const CHOICE_TYPES = ['SINGLE', 'MULTI', 'PICTURE', 'CHOOSE_CODE', 'ERROR_MEANING']
const CODE_SHOWN = ['CODE_OUTPUT', 'CODE_VALUE', 'FIND_BUG', 'FILL_BLANK', 'ERROR_MEANING']

export function blankQuestion(type = 'SINGLE'): Q {
  const extra: Partial<Q> = type === 'FORMULA' ? { formula: '', vars: [{ name: 'V', min: 3, max: 12, step: 1 }], tolerancePct: 1 }
    : type === 'ROBOT' ? { robot: { cols: 6, rows: 5, cells: { '5,4': 'GOAL', '2,1': 'WALL', '2,2': 'WALL', '2,3': 'WALL' }, start: { x: 0, y: 0, dir: 'E' }, goal: 'REACH', moves: ['F', 'L', 'R'], blocks: false, maxCommands: 0, mode: 'PROGRAM', program: [] } }
    : type === 'HTML' ? { htmlRule: 'KEY', htmlHeight: 380 } : type === 'HOTSPOT' ? { zones: [] } : {}
  return { ...extra, id: uid(), type, textEn: '', textAr: '', points: 1, language: 'python', options: CHOICE_TYPES.includes(type) ? [{ id: uid(), textEn: '', textAr: '' }, { id: uid(), textEn: '', textAr: '' }] : [], correct: [], items: [], pairs: [], tests: [] }
}

export function QuestionEditor({ q, onChange, onRemove, index, subjectId, types }: { q: Q; onChange: (q: Q) => void; onRemove?: () => void; index?: number; subjectId?: string | null; types?: string[] }) {
  const set = (p: Partial<Q>) => onChange({ ...q, ...p })
  const isChoice = CHOICE_TYPES.includes(q.type)
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 bg-slate-50/50 p-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        {index !== undefined && <span className="text-xs font-bold text-slate-500">Q{index + 1}</span>}
        <Select value={q.type} onValueChange={(t) => onChange({ ...blankQuestion(t), id: q.id, textEn: q.textEn, textAr: q.textAr, points: q.points, code: q.code, language: q.language })}>
          <SelectTrigger className="h-8 w-72 text-xs"><SelectValue /></SelectTrigger>
          <SelectContent>{(types ?? Object.keys(TYPE_LABELS)).map((k) => <SelectItem key={k} value={k}>{typeLabel(k)}</SelectItem>)}</SelectContent>
        </Select>
        <label className="flex items-center gap-1 text-xs">{L('Points', 'الدرجة')} <Input type="number" min={0} className="h-8 w-16" value={q.points} onChange={(e) => set({ points: Number(e.target.value) || 0 })} /></label>
        {(CODE_SHOWN.includes(q.type) || ['PARSONS', 'CHOOSE_CODE', 'MATCH_CODE', 'WRITE_CODE'].includes(q.type)) && (
          <Select value={q.language ?? 'python'} onValueChange={(l) => set({ language: l })}>
            <SelectTrigger className="h-8 w-32 text-xs"><SelectValue /></SelectTrigger>
            <SelectContent><SelectItem value="python">Python</SelectItem><SelectItem value="javascript">JavaScript</SelectItem><SelectItem value="arduino">Arduino</SelectItem><SelectItem value="text">{L('Text', 'نص')}</SelectItem></SelectContent>
          </Select>
        )}
        {onRemove && <button type="button" className="ms-auto text-rose-600" aria-label={L('Remove question', 'شيل السؤال')} onClick={onRemove}><Trash2 className="h-4 w-4" /></button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <Input placeholder={L('Question (English)', 'السؤال (إنجليزي)')} value={q.textEn} onChange={(e) => set({ textEn: e.target.value })} />
        <Input dir="rtl" placeholder="السؤال (عربي)" value={q.textAr} onChange={(e) => set({ textAr: e.target.value })} />
      </div>

      {CODE_SHOWN.includes(q.type) && (
        <div className="space-y-1">
          <textarea dir="ltr" className={`${area} min-h-[100px] font-mono`} placeholder={q.type === 'FILL_BLANK' ? L('Code with ___ where the student fills in', 'كود فيه ___ مكان ما الطالب يكمّل') : q.type === 'ERROR_MEANING' ? L('The error message (and the code, optional)', 'رسالة الخطأ (والكود، اختياري)') : L('Code shown to the student', 'الكود اللي هيظهر للطالب')} value={q.code ?? ''} onChange={(e) => set({ code: e.target.value })} />
          {q.code && <CodeBlock code={q.code} language={q.language} selectedLine={q.type === 'FIND_BUG' ? Number(q.correct[0]) || null : null} onLine={q.type === 'FIND_BUG' ? (n) => set({ correct: [n] }) : undefined} />}
          {q.type === 'FIND_BUG' && <p className="text-[10px] text-slate-500">{L('Click the line that has the mistake', 'دوس على السطر اللي فيه الغلطة')} ({q.correct[0] ? `${L('line', 'سطر')} ${q.correct[0]}` : L('none chosen', 'لسه ماختارتش')}).</p>}
        </div>
      )}

      {isChoice && (
        <div className="space-y-1">
          {q.options.map((o, k) => (
            <div key={o.id} className="flex items-start gap-2">
              <input className="mt-2" type={q.type === 'MULTI' ? 'checkbox' : 'radio'} name={`c-${q.id}`} title={L('Correct', 'الصح')} checked={q.correct.includes(o.id)}
                onChange={(e) => set({ correct: q.type === 'MULTI' ? (e.target.checked ? [...q.correct, o.id] : q.correct.filter((x) => x !== o.id)) : [o.id] })} />
              {q.type === 'CHOOSE_CODE' ? (
                <textarea dir="ltr" className={`${area} h-20 flex-1 font-mono`} placeholder={`${L('Code', 'كود')} ${k + 1}`} value={o.code ?? ''} onChange={(e) => set({ options: q.options.map((x) => (x.id === o.id ? { ...x, code: e.target.value } : x)) })} />
              ) : (
                <>
                  <Input className="h-8" placeholder={q.type === 'PICTURE' ? L(`Picture ${k + 1} label / emoji (e.g. 🐱)`, `صورة ${k + 1}: اسم / إيموجي (مثلًا 🐱)`) : `${L('Choice', 'اختيار')} ${k + 1}`} value={o.textEn} onChange={(e) => set({ options: q.options.map((x) => (x.id === o.id ? { ...x, textEn: e.target.value } : x)) })} />
                  <Input className="h-8" dir="rtl" placeholder={`اختيار ${k + 1}`} value={o.textAr} onChange={(e) => set({ options: q.options.map((x) => (x.id === o.id ? { ...x, textAr: e.target.value } : x)) })} />
                </>
              )}
              <button type="button" className="mt-2" aria-label={L('Remove choice', 'شيل الاختيار')} onClick={() => set({ options: q.options.filter((x) => x.id !== o.id), correct: q.correct.filter((x) => x !== o.id) })}><Trash2 className="h-3 w-3 text-slate-400" /></button>
            </div>
          ))}
          <button type="button" className="text-xs text-indigo-600" onClick={() => set({ options: [...q.options, { id: uid(), textEn: '', textAr: '' }] })}>{L('+ choice', '+ اختيار')}</button>
          <p className="text-[10px] text-slate-400">{L('Tick the correct choice(s).', 'علّم على الاختيار (أو الاختيارات) الصح.')}</p>
        </div>
      )}

      {q.type === 'TRUE_FALSE' && (
        <Select value={String(q.correct[0] ?? '')} onValueChange={(v) => set({ correct: [v] })}>
          <SelectTrigger className="h-8 w-40 text-xs"><SelectValue placeholder={L('Correct answer', 'الإجابة الصح')} /></SelectTrigger>
          <SelectContent><SelectItem value="true">True / صح</SelectItem><SelectItem value="false">False / خطأ</SelectItem></SelectContent>
        </Select>
      )}
      {(q.type === 'NUMBER' || q.type === 'CODE_VALUE') && (
        <div className="flex flex-wrap gap-2">
          <Input className="h-8 w-48" placeholder={q.type === 'CODE_VALUE' ? L('Correct value (number or text)', 'القيمة الصح (رقم أو نص)') : L('Correct number', 'الرقم الصح')} value={q.correct[0] ?? ''} onChange={(e) => set({ correct: e.target.value === '' ? [] : [e.target.value] })} />
          <Input className="h-8 w-28" type="number" placeholder={L('± tolerance', '± السماح')} value={q.tolerance ?? ''} onChange={(e) => set({ tolerance: e.target.value === '' ? undefined : Number(e.target.value) })} />
        </div>
      )}
      {q.type === 'SHORT' && <Input className="h-8" placeholder={L('Accepted answers, separated by |', 'الإجابات المقبولة، بينهم |')} value={q.correct.join(' | ')} onChange={(e) => set({ correct: e.target.value.split('|').map((x) => x.trim()).filter(Boolean) })} />}
      {q.type === 'CODE_OUTPUT' && <textarea dir="ltr" className={`${area} h-20 font-mono`} placeholder={L('Exact output (each printed line on its own line)', 'الناتج بالظبط (كل سطر مطبوع في سطر)')} value={String(q.correct[0] ?? '')} onChange={(e) => set({ correct: e.target.value ? [e.target.value] : [] })} />}
      {q.type === 'FILL_BLANK' && (
        <div className="space-y-1">
          {Array.from({ length: Math.max(1, (q.code?.match(/___/g) ?? []).length) }, (_, i) => (
            <Input key={i} className="h-8" placeholder={L(`Blank ${i + 1}: accepted answers separated by |`, `الفراغ ${i + 1}: الإجابات المقبولة بينهم |`)} value={String(q.correct[i] ?? '')} onChange={(e) => { const c = [...q.correct]; c[i] = e.target.value; set({ correct: c }) }} />
          ))}
        </div>
      )}
      {(q.type === 'ORDER' || q.type === 'PARSONS') && (
        <div className="space-y-1">
          <p className="text-[10px] text-slate-500">{L('Write the items in the CORRECT order; students see them mixed.', 'اكتبهم بالترتيب الصح، والطلبة بيشوفوهم متلخبطين.')}</p>
          {q.items.map((it, k) => (
            <div key={it.id} className="flex items-center gap-2">
              <span className="w-5 text-xs text-slate-400">{k + 1}.</span>
              <Input className={`h-8 ${q.type === 'PARSONS' ? 'font-mono' : ''}`} dir={q.type === 'PARSONS' ? 'ltr' : undefined} value={it.textEn} onChange={(e) => set({ items: q.items.map((x) => (x.id === it.id ? { ...x, textEn: e.target.value } : x)) })} />
              {q.type === 'ORDER' && <Input className="h-8" dir="rtl" placeholder="عربي" value={it.textAr} onChange={(e) => set({ items: q.items.map((x) => (x.id === it.id ? { ...x, textAr: e.target.value } : x)) })} />}
              <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => set({ items: q.items.filter((x) => x.id !== it.id) })}><Trash2 className="h-3 w-3 text-slate-400" /></button>
            </div>
          ))}
          <button type="button" className="text-xs text-indigo-600" onClick={() => set({ items: [...q.items, { id: uid(), textEn: '', textAr: '' }] })}>{q.type === 'PARSONS' ? L('+ line', '+ سطر') : L('+ item', '+ عنصر')}</button>
        </div>
      )}
      {(q.type === 'MATCH' || q.type === 'MATCH_CODE') && (
        <div className="space-y-1">
          {q.pairs.map((p) => (
            <div key={p.id} className="flex items-start gap-2">
              <textarea dir={q.type === 'MATCH_CODE' ? 'ltr' : undefined} className={`${area} h-10 flex-1 ${q.type === 'MATCH_CODE' ? 'font-mono' : ''}`} placeholder={q.type === 'MATCH_CODE' ? L('code', 'الكود') : L('left', 'اليمين')} value={p.left} onChange={(e) => set({ pairs: q.pairs.map((x) => (x.id === p.id ? { ...x, left: e.target.value } : x)) })} />
              <span className="pt-2">↔</span>
              <textarea className={`${area} h-10 flex-1`} placeholder={q.type === 'MATCH_CODE' ? L('output', 'الناتج') : L('right', 'الشمال')} value={p.right} onChange={(e) => set({ pairs: q.pairs.map((x) => (x.id === p.id ? { ...x, right: e.target.value } : x)) })} />
              <button type="button" className="pt-2" aria-label={L('Remove', 'شيل')} onClick={() => set({ pairs: q.pairs.filter((x) => x.id !== p.id) })}><Trash2 className="h-3 w-3 text-slate-400" /></button>
            </div>
          ))}
          <button type="button" className="text-xs text-indigo-600" onClick={() => set({ pairs: [...q.pairs, { id: uid(), left: '', right: '' }] })}>{L('+ pair', '+ زوج')}</button>
        </div>
      )}
      {q.type === 'WRITE_CODE' && (
        <div className="space-y-1">
          <textarea dir="ltr" className={`${area} h-16 font-mono`} placeholder={L('Starting code (optional)', 'كود البداية (اختياري)')} value={q.starter ?? ''} onChange={(e) => set({ starter: e.target.value })} />
          {q.tests.map((t, i) => (
            <div key={t.id} className="flex items-start gap-2">
              <span className="pt-2 text-xs text-slate-400">T{i + 1}</span>
              <textarea dir="ltr" className={`${area} h-12 flex-1 font-mono`} placeholder={L('input', 'المدخل')} value={t.input} onChange={(e) => set({ tests: q.tests.map((x) => (x.id === t.id ? { ...x, input: e.target.value } : x)) })} />
              <textarea dir="ltr" className={`${area} h-12 flex-1 font-mono`} placeholder={L('expected output', 'الناتج المتوقع')} value={t.expected} onChange={(e) => set({ tests: q.tests.map((x) => (x.id === t.id ? { ...x, expected: e.target.value } : x)) })} />
              <label className="flex items-center gap-1 pt-2 text-[11px] text-slate-500" title={L('The student does not see the expected output', 'الطالب مش بيشوف الناتج المتوقع')}><input type="checkbox" checked={!!t.hidden} onChange={(e) => set({ tests: q.tests.map((x) => (x.id === t.id ? { ...x, hidden: e.target.checked } : x)) })} /> {L('Hidden', 'مخفي')}</label>
              <button type="button" className="pt-2" aria-label={L('Remove', 'شيل')} onClick={() => set({ tests: q.tests.filter((x) => x.id !== t.id) })}><Trash2 className="h-3 w-3 text-slate-400" /></button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" className="h-7 gap-1 text-xs" onClick={() => set({ tests: [...q.tests, { id: uid(), input: '', expected: '', points: 1 }] })}><Plus className="h-3 w-3" /> {L('Test', 'اختبار')}</Button>
          <p className="text-[10px] text-slate-400">{L("Tests run in the student's browser; you confirm the points in the quiz results. Not for Arduino.", 'الاختبارات بتشتغل في متصفح الطالب، وأنت بتأكّد الدرجة في نتايج الكويز. مش لـ Arduino.')}</p>
        </div>
      )}
      {['FORMULA', 'HOTSPOT', 'ROBOT', 'HTML'].includes(q.type) && <QuizEngineFields q={q} set={set} />}
      {q.type !== 'HOTSPOT' && <QuizImageField q={q} set={set} />}
      {q.type !== 'WRITE_CODE' && <QuizHintField q={q} set={set} />}
      <QuizExplainField q={q} set={set} />
      <SkillPicker subjectId={subjectId} value={q.skillIds} onChange={(skillIds) => set({ skillIds })} />
    </div>
  )
}

/** Make the editor's shape fit the server schema (numbers, empty strings). */
export function cleanQuestion(q: Q): Q {
  const correct = (q.type === 'FIND_BUG' ? q.correct.map(Number) : q.type === 'NUMBER' ? q.correct.map((c) => Number(c)) : q.correct).filter((c) => c !== '' && c !== undefined && !(typeof c === 'number' && Number.isNaN(c)))
  return { ...q, correct, language: q.language ?? 'python' }
}
