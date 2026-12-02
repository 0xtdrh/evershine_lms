'use client'

/**
 * S104 / S106 (owner 30/11): editor fields of the general question engines — code with any question, the wrong line,
 * order, match, a picture with right areas, a formula with numbers per student — and the hint. Mobile first.
 */

import { useMemo, useRef, useState } from 'react'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { CODE_LANGS, evaluate, formulaAnswer, formulaValues, type InteractiveItem } from '@/lib/videos/interactive'
import { ArrowDown, ArrowUp, Code2, Lightbulb, Plus, Trash2 } from 'lucide-react'
import { ArenaEditor } from '@/components/robot/RobotArena'
import { HintFields } from '@/components/quizzes/QuizEngineFields'
import { SkillPicker } from '@/components/curriculum/SkillPicker'

const uid = () => Math.random().toString(36).slice(2, 10)
const inp = 'h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
const small = 'flex h-9 w-9 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-slate-50'
type Patch = (p: Partial<InteractiveItem>) => void

/** code shown with the question (any type; needed for «the wrong line») */
export function CodeField({ i, patch }: { i: InteractiveItem; patch: Patch }) {
  const [open, setOpen] = useState(!!i.code || i.qtype === 'LINE')
  if (!open && i.qtype !== 'LINE') return <button type="button" onClick={() => setOpen(true)} className="flex items-center gap-1 text-xs text-indigo-700"><Code2 className="h-3.5 w-3.5" /> {L('Show code with the question', 'اعرض كود مع السؤال')}</button>
  const lines = i.code.split('\n')
  return (
    <div className="space-y-1 rounded-md border border-slate-200 bg-slate-50 p-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-slate-600">{L('Code', 'الكود')}</span>
        <select className="h-8 rounded-md border border-slate-200 bg-white px-1 text-xs" value={i.codeLang} onChange={(e) => patch({ codeLang: e.target.value as InteractiveItem['codeLang'] })}>{CODE_LANGS.map((c) => <option key={c} value={c}>{c}</option>)}</select>
      </div>
      <textarea dir="ltr" spellCheck={false} className="min-h-[110px] w-full rounded-md border border-slate-200 bg-white p-2 font-mono text-xs" value={i.code} onChange={(e) => patch({ code: e.target.value })} />
      {i.qtype === 'LINE' && i.code.trim() && (
        <div className="space-y-0.5">
          <p className="text-xs text-slate-500">{L('Tap the wrong line(s):', 'دوس على السطر (أو السطور) الغلط:')}</p>
          <div dir="ltr" className="overflow-x-auto rounded-md bg-slate-900 p-1 font-mono text-xs">
            {lines.map((l, k) => {
              const on = i.lines.includes(k + 1)
              return <button key={k} type="button" onClick={() => patch({ lines: on ? i.lines.filter((x) => x !== k + 1) : [...i.lines, k + 1].sort((a, b) => a - b) })} className={`flex min-h-7 w-full items-center gap-2 rounded px-1 text-start ${on ? 'bg-rose-600 text-white' : 'text-slate-100 hover:bg-slate-800'}`}><span className="w-5 shrink-0 text-end text-slate-400">{k + 1}</span><span className="whitespace-pre">{l || ' '}</span></button>
            })}
          </div>
        </div>
      )}
    </div>
  )
}

function OrderField({ i, patch }: { i: InteractiveItem; patch: Patch }) {
  const steps = i.steps
  const move = (k: number, d: number) => { const s = [...steps]; const [x] = s.splice(k, 1); s.splice(k + d, 0, x); patch({ steps: s }) }
  return (
    <div className="space-y-1">
      <p className="text-xs text-slate-500">{L('Write the steps in the RIGHT order — the student gets them mixed.', 'اكتب الخطوات بالترتيب الصح — الطالب بيشوفها متلخبطة.')}</p>
      {steps.map((s, k) => (
        <div key={s.id} className="flex items-center gap-1">
          <span className="w-5 text-center text-xs text-slate-400">{k + 1}</span>
          <input dir="auto" className={inp} value={s.textAr || s.textEn} onChange={(e) => patch({ steps: steps.map((x) => (x.id === s.id ? { ...x, textAr: e.target.value, textEn: '' } : x)) })} />
          <button type="button" disabled={k === 0} onClick={() => move(k, -1)} className={small} aria-label={L('Up', 'لفوق')}><ArrowUp className="h-4 w-4" /></button>
          <button type="button" disabled={k === steps.length - 1} onClick={() => move(k, 1)} className={small} aria-label={L('Down', 'لتحت')}><ArrowDown className="h-4 w-4" /></button>
          <button type="button" onClick={() => patch({ steps: steps.filter((x) => x.id !== s.id) })} className={small} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      {steps.length < 12 && <button type="button" onClick={() => patch({ steps: [...steps, { id: uid(), textEn: '', textAr: '' }] })} className="flex items-center gap-1 text-xs text-indigo-700"><Plus className="h-3.5 w-3.5" /> {L('Step', 'خطوة')}</button>}
    </div>
  )
}

function MatchField({ i, patch }: { i: InteractiveItem; patch: Patch }) {
  const set = (id: string, p: Partial<InteractiveItem['pairs'][number]>) => patch({ pairs: i.pairs.map((x) => (x.id === id ? { ...x, ...p } : x)) })
  return (
    <div className="space-y-1">
      <p className="text-xs text-slate-500">{L('Each line is a right pair — the student gets the right side mixed.', 'كل سطر زوج صح — الطالب بيشوف الناحية التانية متلخبطة.')}</p>
      {i.pairs.map((x) => (
        <div key={x.id} className="flex items-center gap-1">
          <input dir="auto" className={inp} placeholder={L('e.g. LED', 'مثلًا LED')} value={x.leftAr || x.leftEn} onChange={(e) => set(x.id, { leftAr: e.target.value, leftEn: '' })} />
          <span className="text-slate-400">↔</span>
          <input dir="auto" className={inp} placeholder={L('e.g. pin 13', 'مثلًا رجل 13')} value={x.rightAr || x.rightEn} onChange={(e) => set(x.id, { rightAr: e.target.value, rightEn: '' })} />
          <button type="button" onClick={() => patch({ pairs: i.pairs.filter((y) => y.id !== x.id) })} className={small} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      {i.pairs.length < 10 && <button type="button" onClick={() => patch({ pairs: [...i.pairs, { id: uid(), rid: uid(), leftEn: '', leftAr: '', rightEn: '', rightAr: '' }] })} className="flex items-center gap-1 text-xs text-indigo-700"><Plus className="h-3.5 w-3.5" /> {L('Pair', 'زوج')}</button>}
    </div>
  )
}

/** Batch 3: upload a picture to our server (works without Cloudinary) — returns its url */
export function ImageUpload({ onDone, label }: { onDone: (url: string) => void; label?: string }) {
  const [busy, setBusy] = useState(false)
  const pick = () => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = 'image/png,image/jpeg,image/webp,image/gif'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      if (f.size > 3 * 1024 * 1024) { notify.error(L('The picture is too big (3 MB at most)', 'الصورة كبيرة (3 ميجا بالكتير)')); return }
      setBusy(true)
      try {
        const r = await fetch('/api/curriculum/images', { method: 'POST', headers: { 'Content-Type': f.type || 'application/octet-stream', 'x-file-name': encodeURIComponent(f.name).slice(0, 200) }, body: f })
        const j = await r.json()
        if (!j?.success) throw new Error(j?.error?.message ?? L('Upload failed', 'الرفع فشل'))
        onDone(j.data.url)
      } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
    }
    input.click()
  }
  return <button type="button" disabled={busy} onClick={pick} className="flex min-h-10 shrink-0 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold">{busy ? '…' : `📷 ${label ?? L('Upload a picture', 'ارفع صورة')}`}</button>
}

/** a picture shown with ANY question (upload or link) */
export function QuestionImageField({ value, onChange }: { value: string; onChange: (url: string) => void }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <ImageUpload onDone={onChange} label={value ? L('Change the picture', 'غيّر الصورة') : L('Picture with the question', 'صورة مع السؤال')} />
        {value && <button type="button" onClick={() => onChange('')} className="text-xs text-rose-600">{L('Remove', 'شيل')}</button>}
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      {value && <img src={value} alt="" className="max-h-40 rounded-md border border-slate-200" />}
    </div>
  )
}

/** picture link + tap the picture to put a right area (its size can be changed) */
export function HotspotField({ i, patch }: { i: InteractiveItem; patch: Patch }) {
  const img = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState(10)
  const tap = (e: React.MouseEvent) => {
    const r = img.current!.getBoundingClientRect()
    const x = ((e.clientX - r.left) / r.width) * 100, y = ((e.clientY - r.top) / r.height) * 100
    const h = size * (r.width / r.height)
    patch({ zones: [...i.zones, { x: Math.max(0, Math.min(100 - size, x - size / 2)), y: Math.max(0, Math.min(100 - h, y - h / 2)), w: size, h: Math.min(100, h) }].slice(0, 10) })
  }
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-2">
        <ImageUpload onDone={(url) => patch({ image: url, zones: [] })} />
        <input dir="ltr" className={inp} placeholder={L('or a picture link https://…', 'أو لينك صورة https://…')} value={i.image} onChange={(e) => patch({ image: e.target.value.trim() })} />
      </div>
      {i.image && (
        <>
          <p className="text-xs text-slate-500">{L('Tap the picture where the RIGHT place is (you can add more than one).', 'دوس على الصورة في المكان الصح (ينفع أكتر من مكان).')}</p>
          <div ref={img} onClick={tap} className="relative cursor-crosshair overflow-hidden rounded-md border border-slate-200">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={i.image} alt="" className="block w-full select-none" draggable={false} />
            {i.zones.map((z, k) => <span key={k} className="absolute rounded border-2 border-emerald-500 bg-emerald-400/30" style={{ left: `${z.x}%`, top: `${z.y}%`, width: `${z.w}%`, height: `${z.h}%` }} />)}
          </div>
          <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
            <label className="flex items-center gap-1">{L('Area size', 'حجم المكان')} <input type="range" min={3} max={40} value={size} onChange={(e) => setSize(Number(e.target.value))} /></label>
            {i.zones.length > 0 && <button type="button" onClick={() => patch({ zones: i.zones.slice(0, -1) })} className="text-rose-600">{L('Remove the last area', 'شيل آخر مكان')}</button>}
          </div>
        </>
      )}
    </div>
  )
}

export function FormulaField({ i, patch }: { i: InteractiveItem; patch: Patch }) {
  const sample = useMemo(() => {
    try { const v = formulaValues(i, 'sample'); return { vals: v, answer: evaluate(i.formula, v) } } catch { return null }
  }, [i])
  const setVar = (k: number, p: Partial<InteractiveItem['vars'][number]>) => patch({ vars: i.vars.map((v, n) => (n === k ? { ...v, ...p } : v)) })
  const num = (s: string) => (s.trim() === '' || Number.isNaN(Number(s)) ? 0 : Number(s))
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{L('Write {V} in the question where a number goes. Each student gets his own numbers; the answer is worked out with the formula.', 'اكتب {V} في السؤال مكان الرقم. كل طالب بياخد أرقام مختلفة، والإجابة بتتحسب بالمعادلة.')}</p>
      <label className="block text-xs text-slate-600">{L('Formula', 'المعادلة')} <span className="text-slate-400">(+ − * / ^ sqrt round …)</span>
        <input dir="ltr" className={`${inp} font-mono`} placeholder="V / R * 1000" value={i.formula} onChange={(e) => patch({ formula: e.target.value })} />
      </label>
      {i.vars.map((v, k) => (
        <div key={k} className="grid grid-cols-[4rem_1fr_1fr_1fr_auto] items-end gap-1 text-xs">
          <label>{L('Name', 'الاسم')}<input dir="ltr" className={inp} value={v.name} onChange={(e) => setVar(k, { name: e.target.value.replace(/[^\w]/g, '').slice(0, 12) })} /></label>
          <label>{L('From', 'من')}<input dir="ltr" inputMode="decimal" className={inp} value={v.min} onChange={(e) => setVar(k, { min: num(e.target.value) })} /></label>
          <label>{L('To', 'لحد')}<input dir="ltr" inputMode="decimal" className={inp} value={v.max} onChange={(e) => setVar(k, { max: num(e.target.value) })} /></label>
          <label>{L('Step', 'كل')}<input dir="ltr" inputMode="decimal" className={inp} value={v.step} onChange={(e) => setVar(k, { step: num(e.target.value) || 1 })} /></label>
          <button type="button" onClick={() => patch({ vars: i.vars.filter((_, n) => n !== k) })} className={small} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>
        </div>
      ))}
      {i.vars.length < 6 && <button type="button" onClick={() => patch({ vars: [...i.vars, { name: ['V', 'R', 'I', 'P', 'T', 'N'].find((n) => !i.vars.some((v) => v.name === n)) ?? 'X', min: 1, max: 10, step: 1 }] })} className="flex items-center gap-1 text-xs text-indigo-700"><Plus className="h-3.5 w-3.5" /> {L('Number', 'رقم')}</button>}
      <div className="grid grid-cols-2 gap-2">
        <label className="block text-xs text-slate-600">{L('Accept ± %', 'يقبل ± %')}<input type="number" min={0} max={50} className={inp} value={i.tolerancePct} onChange={(e) => patch({ tolerancePct: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} /></label>
        <label className="block text-xs text-slate-600">{L('Unit', 'الوحدة')}<input dir="ltr" className={inp} placeholder="mA" value={i.unit} onChange={(e) => patch({ unit: e.target.value })} /></label>
      </div>
      {i.formula && <p className="rounded-md bg-emerald-50 p-2 text-xs text-emerald-800">{sample && Number.isFinite(sample.answer) ? L(`Example: ${Object.entries(sample.vals).map(([k, v]) => `${k} = ${v}`).join(', ')} → answer ${formulaAnswer(i, 'sample')} ${i.unit}`, `مثال: ${Object.entries(sample.vals).map(([k, v]) => `${k} = ${v}`).join('، ')} ← الإجابة ${formulaAnswer(i, 'sample')} ${i.unit}`) : L('The formula does not work yet.', 'المعادلة لسه مش شغالة.')}</p>}
    </div>
  )
}

/** S107: an uploaded HTML file shows the question; the right answer is written HERE (or the file's own option buttons) */
export function HtmlField({ i, patch }: { i: InteractiveItem; patch: Patch }) {
  const [busy, setBusy] = useState(false)
  const [info, setInfo] = useState<{ questions: number; optionButtons: number; blocked: string[] } | null>(null)
  const upload = () => {
    const input = document.createElement('input')
    input.type = 'file'; input.accept = '.html,.htm,text/html'
    input.onchange = async () => {
      const f = input.files?.[0]
      if (!f) return
      setBusy(true)
      try {
        const r = await fetch('/api/curriculum/html-files', { method: 'POST', headers: { 'Content-Type': 'text/html', 'x-file-name': encodeURIComponent(f.name).slice(0, 200) }, body: f })
        const j = await r.json()
        if (!j?.success) throw new Error(j?.error?.message ?? L('Upload failed', 'الرفع فشل'))
        patch({ htmlFile: { fileId: j.data.fileId, name: f.name.slice(0, 200) }, ...(j.data.check?.optionButtons ? { htmlRule: 'KEY' } : {}) })
        setInfo(j.data.check ?? null)
      } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
    }
    input.click()
  }
  return (
    <div className="space-y-2">
      <p className="text-xs text-slate-500">{L('The file shows the question in any shape (a simulation, a drawing, a game). It sends only the student\u2019s answer; the right answer stays here on the server.', 'الملف بيعرض السؤال بأي شكل (محاكاة، رسم، لعبة)، وبيبعت إجابة الطالب بس؛ الإجابة الصح بتفضل هنا على السيرفر.')}</p>
      <button type="button" disabled={busy} onClick={upload} className="flex min-h-10 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-xs font-semibold">{busy ? '…' : i.htmlFile ? L('Replace the file', 'غيّر الملف') : L('Upload the HTML file', 'ارفع ملف الـ HTML')}</button>
      {i.htmlFile && <p className="text-xs text-slate-600">📄 {i.htmlFile.name}{info ? ` · ${L(`${info.optionButtons} option button(s)`, `${info.optionButtons} زرار إجابة`)}` : ''}{info?.blocked.length ? ` · ${L('blocked:', 'هيتمنع:')} ${info.blocked.join(', ')}` : ''}</p>}
      <label className="block text-xs text-slate-600">{L('How is it graded?', 'بيتصحح إزاي؟')}
        <select className={inp} value={i.htmlRule} onChange={(e) => patch({ htmlRule: e.target.value as InteractiveItem['htmlRule'] })}>
          <option value="KEY">{L('The file\u2019s own answer buttons (data-ok)', 'أزرار الإجابات اللي جوّه الملف (data-ok)')}</option>
          <option value="TEXT">{L('A word / text the file sends', 'كلمة / نص الملف بيبعته')}</option>
          <option value="NUMBER">{L('A number the file sends', 'رقم الملف بيبعته')}</option>
        </select>
      </label>
      {i.htmlRule === 'TEXT' && <label className="block text-xs text-slate-600">{L('Right answers (separate with ،)', 'الإجابات الصح (افصل بينهم بـ ،)')}<input dir="auto" className={inp} value={i.accepted.join('، ')} onChange={(e) => patch({ accepted: e.target.value.split(/[،,]/).map((x) => x.trim()).filter(Boolean).slice(0, 10) })} /></label>}
      {i.htmlRule === 'NUMBER' && (
        <div className="grid grid-cols-3 gap-2 text-xs text-slate-600">
          <label>{L('Right number', 'الرقم الصح')}<input dir="ltr" inputMode="decimal" className={inp} value={i.htmlNumber ?? ''} onChange={(e) => patch({ htmlNumber: e.target.value.trim() === '' || Number.isNaN(Number(e.target.value)) ? null : Number(e.target.value) })} /></label>
          <label>{L('± %', '± %')}<input type="number" min={0} max={50} className={inp} value={i.tolerancePct} onChange={(e) => patch({ tolerancePct: Math.max(0, Math.min(50, Number(e.target.value) || 0)) })} /></label>
          <label>{L('Unit', 'الوحدة')}<input dir="ltr" className={inp} value={i.unit} onChange={(e) => patch({ unit: e.target.value })} /></label>
        </div>
      )}
      <p className="text-[11px] text-slate-500">{L('In the file: TechNova.answer({ answer: … }) sends the answer; with answer buttons nothing is needed.', 'جوّه الملف: TechNova.answer({ answer: … }) بيبعت الإجابة؛ ومع أزرار الإجابات مش محتاج حاجة.')}</p>
      <label className="flex items-center gap-2 text-xs text-slate-600">{L('Height', 'الارتفاع')} <input type="number" min={200} max={900} className={`${inp} w-24`} value={i.htmlHeight} onChange={(e) => patch({ htmlHeight: Math.max(200, Math.min(900, Number(e.target.value) || 380)) })} /></label>
    </div>
  )
}

/** the fields of the chosen type + the hint (shown for every auto-graded type) */
export function TypeFields({ i, patch, subjectId }: { i: InteractiveItem; patch: Patch; subjectId?: string }) {
  return (
    <>
      {i.qtype !== 'ROBOT' && i.qtype !== 'HTML' && <CodeField i={i} patch={patch} />}
      {/* batch 3: a picture with any question (the picture question has its own) */}
      {i.qtype !== 'HOTSPOT' && <QuestionImageField value={i.image} onChange={(image) => patch({ image })} />}
      {i.qtype === 'ORDER' && <OrderField i={i} patch={patch} />}
      {i.qtype === 'MATCH' && <MatchField i={i} patch={patch} />}
      {i.qtype === 'HOTSPOT' && <HotspotField i={i} patch={patch} />}
      {i.qtype === 'FORMULA' && <FormulaField i={i} patch={patch} />}
      {i.qtype === 'ROBOT' && <ArenaEditor value={i.robot} onChange={(robot) => patch({ robot })} />}
      {i.qtype === 'HTML' && <HtmlField i={i} patch={patch} />}
      {/* item 7: the course skills this question measures (the skills chart counts it on them) */}
      {i.qtype !== 'SHORT' && <SkillPicker subjectId={subjectId} value={i.skillIds} onChange={(skillIds) => patch({ skillIds })} />}
      {i.qtype !== 'SHORT' && i.qtype !== 'BUILD' && <HintFields text={i.hintAr || i.hintEn} off={i.hintOff} keep={i.hintKeepPct} onChange={(p) => patch({ ...(p.text !== undefined ? { hintAr: p.text, hintEn: '' } : {}), ...(p.off !== undefined ? { hintOff: p.off } : {}), ...(p.keep !== undefined ? { hintKeepPct: p.keep } : {}) })} />}
    </>
  )
}
