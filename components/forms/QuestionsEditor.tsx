'use client'

/**
 * 6-1 forms: the questions of a form — add (by type), write them in Arabic and English, required, the step they show on,
 * choices, «show if», move up / down, remove. Phone first: each question is a card that opens.
 */
import { useState } from 'react'
import { ArrowDown, ArrowUp, ChevronDown, Copy, Plus, Trash2 } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { FIELD_TYPES, REF_KINDS, SHOW_OPS, type FieldType, type FormField } from '@/lib/forms/rules'
import { BottomSheet } from '@/components/ui/bottom-sheet'

export const TYPE_LABEL: Record<FieldType, [string, string, string]> = {
  SHORT_TEXT: ['Short text', 'نص قصير', '✏️'], LONG_TEXT: ['Long text', 'نص طويل', '📝'], PHONE: ['Mobile', 'موبايل', '📱'], EMAIL: ['E-mail', 'إيميل', '✉️'],
  NUMBER: ['Number', 'رقم', '🔢'], DATE: ['Date', 'تاريخ', '📅'], SINGLE: ['One choice', 'اختيار واحد', '🔘'], MULTI: ['Many choices', 'أكتر من اختيار', '☑️'],
  IMAGE_CHOICE: ['Choice with pictures', 'اختيار بالصور', '🖼️'], YES_NO: ['Yes / no', 'أيوه / لأ', '👍'], RATING: ['Stars 1–5', 'نجوم 1–5', '⭐'],
  CONSENT: ['Consent', 'موافقة', '✅'], CONTACT: ['Name + mobile (the family)', 'الاسم والموبايل (العيلة)', '👤'], CHILDREN: ['The children', 'الأطفال', '🧒'],
  REF: ['From the system (course, branch…)', 'من السيستم (كورس، فرع…)', '🔗'], TEXT_BLOCK: ['Title / paragraph', 'عنوان / فقرة', '🔤'],
}
const OP_LABEL: Record<string, [string, string]> = { eq: ['is', 'بيساوي'], neq: ['is not', 'مش بيساوي'], in: ['is one of', 'واحد من'], gte: ['≥', '≥'], lte: ['≤', '≤'], filled: ['is answered', 'اتجاوب'], empty: ['is empty', 'فاضي'] }
const inp = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
const newId = (type: string) => `${type.toLowerCase().replace(/_/g, '')}_${Math.random().toString(36).slice(2, 6)}`

export function QuestionsEditor({ fields, onChange }: { fields: FormField[]; onChange: (f: FormField[]) => void }) {
  const [open, setOpen] = useState<string | null>(fields[0]?.id ?? null)
  const [adding, setAdding] = useState(false)
  const set = (id: string, p: Partial<FormField>) => onChange(fields.map((f) => (f.id === id ? { ...f, ...p } : f)))
  const move = (i: number, d: -1 | 1) => { const n = [...fields]; const j = i + d; if (j < 0 || j >= n.length) return; [n[i], n[j]] = [n[j], n[i]]; onChange(n) }
  const add = (type: FieldType) => {
    const step = fields.length ? Math.max(...fields.map((f) => f.step)) : 1
    const f: FormField = { id: newId(type), type, labelEn: '', labelAr: '', required: false, step,
      ...(['SINGLE', 'MULTI', 'IMAGE_CHOICE'].includes(type) ? { options: [{ id: 'o1', labelEn: '', labelAr: 'اختيار 1' }, { id: 'o2', labelEn: '', labelAr: 'اختيار 2' }] } : {}),
      ...(type === 'REF' ? { refKind: 'TRACK' as const } : {}) } as FormField
    onChange([...fields, f]); setOpen(f.id); setAdding(false)
  }
  const steps = [...new Set(fields.map((f) => f.step))].sort((a, b) => a - b)
  return (
    <div className="space-y-3">
      {steps.map((s) => (
        <div key={s} className="space-y-2">
          <p className="text-xs font-bold text-slate-500">{L(`Step ${s}`, `الخطوة ${s}`)}</p>
          {fields.map((f, i) => f.step !== s ? null : (
            <div key={f.id} className="rounded-2xl border border-slate-200 bg-white">
              <button type="button" onClick={() => setOpen(open === f.id ? null : f.id)} className="flex min-h-12 w-full items-center gap-2 px-3 text-start">
                <span className="text-lg">{TYPE_LABEL[f.type][2]}</span>
                <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">{L(f.labelEn || f.labelAr, f.labelAr || f.labelEn) || L(TYPE_LABEL[f.type][0], TYPE_LABEL[f.type][1])}{f.required && <span className="text-rose-500"> *</span>}</span>
                {f.showIf && <span className="rounded-full bg-violet-100 px-2 text-[10px] font-semibold text-violet-700">{L('if…', 'لو…')}</span>}
                <ChevronDown className={`h-4 w-4 text-slate-400 transition ${open === f.id ? 'rotate-180' : ''}`} />
              </button>
              {open === f.id && (
                <div className="space-y-3 border-t border-slate-100 p-3 motion-safe:animate-in motion-safe:fade-in-0">
                  <div className="grid gap-2 sm:grid-cols-2">
                    <label className="text-xs text-slate-600">{L('Question (Arabic)', 'السؤال (عربي)')}<input dir="rtl" className={inp} value={f.labelAr} onChange={(e) => set(f.id, { labelAr: e.target.value })} /></label>
                    <label className="text-xs text-slate-600">{L('Question (English)', 'السؤال (إنجليزي)')}<input dir="ltr" className={inp} value={f.labelEn} onChange={(e) => set(f.id, { labelEn: e.target.value })} /></label>
                    <label className="text-xs text-slate-600">{L('Help (Arabic)', 'توضيح (عربي)')}<input dir="rtl" className={inp} value={f.helpAr ?? ''} onChange={(e) => set(f.id, { helpAr: e.target.value })} /></label>
                    <label className="text-xs text-slate-600">{L('Help (English)', 'توضيح (إنجليزي)')}<input dir="ltr" className={inp} value={f.helpEn ?? ''} onChange={(e) => set(f.id, { helpEn: e.target.value })} /></label>
                  </div>
                  {f.type !== 'TEXT_BLOCK' && (
                    <div className="flex flex-wrap items-center gap-3 text-sm text-slate-700">
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={f.required} onChange={(e) => set(f.id, { required: e.target.checked })} />{L('Required', 'إجباري')}</label>
                      <label className="flex items-center gap-1.5"><input type="checkbox" checked={!!f.sensitive} onChange={(e) => set(f.id, { sensitive: e.target.checked })} />{L('Private (managers only)', 'خاص (للمديرين بس)')}</label>
                      <label className="flex items-center gap-1.5">{L('Step', 'الخطوة')}<input type="number" min={1} max={30} className="h-9 w-16 rounded-lg border border-slate-200 px-2" value={f.step} onChange={(e) => set(f.id, { step: Math.max(1, Math.min(30, Number(e.target.value) || 1)) })} /></label>
                    </div>
                  )}
                  {['SINGLE', 'MULTI', 'IMAGE_CHOICE'].includes(f.type) && <OptionsEditor f={f} set={(p) => set(f.id, p)} />}
                  {(f.type === 'NUMBER' || f.type === 'MULTI') && (
                    <div className="flex gap-2 text-xs text-slate-600">
                      <label>{L('At least', 'أقل حاجة')}<input type="number" className={inp} value={f.min ?? ''} onChange={(e) => set(f.id, { min: e.target.value === '' ? null : Number(e.target.value) })} /></label>
                      <label>{L('At most', 'أكتر حاجة')}<input type="number" className={inp} value={f.max ?? ''} onChange={(e) => set(f.id, { max: e.target.value === '' ? null : Number(e.target.value) })} /></label>
                    </div>
                  )}
                  {f.type === 'REF' && (
                    <label className="block text-xs text-slate-600">{L('Choose from', 'يختار من')}
                      <select className={inp} value={f.refKind ?? 'TRACK'} onChange={(e) => set(f.id, { refKind: e.target.value as FormField['refKind'] })}>
                        {REF_KINDS.map((k) => <option key={k} value={k}>{L({ TRACK: 'Tracks', COURSE: 'Courses', LEVEL: 'Levels', CAMPUS: 'Branches', GROUP: 'Groups' }[k], { TRACK: 'المسارات', COURSE: 'الكورسات', LEVEL: 'المستويات', CAMPUS: 'الفروع', GROUP: 'الجروبات' }[k])}</option>)}
                      </select>
                    </label>
                  )}
                  {f.type === 'CONSENT' && <label className="block text-xs text-slate-600">{L('Link to read (optional)', 'لينك للقراية (اختياري)')}<input dir="ltr" className={inp} value={f.link ?? ''} placeholder="/policies" onChange={(e) => set(f.id, { link: e.target.value || null })} /></label>}
                  {f.type === 'CHILDREN' && <label className="block text-xs text-slate-600">{L('Children at most', 'أكتر عدد أطفال')}<input type="number" min={1} max={8} className={inp} value={f.maxItems ?? 6} onChange={(e) => set(f.id, { maxItems: Math.max(1, Math.min(8, Number(e.target.value) || 6)) })} /></label>}
                  <ShowIfEditor f={f} fields={fields} set={(p) => set(f.id, p)} />
                  <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-2">
                    <button type="button" onClick={() => move(i, -1)} className="inline-flex h-9 items-center gap-1 rounded-lg border px-2 text-xs"><ArrowUp className="h-3.5 w-3.5" />{L('Up', 'لفوق')}</button>
                    <button type="button" onClick={() => move(i, 1)} className="inline-flex h-9 items-center gap-1 rounded-lg border px-2 text-xs"><ArrowDown className="h-3.5 w-3.5" />{L('Down', 'لتحت')}</button>
                    <button type="button" onClick={() => { const c = { ...f, id: newId(f.type) }; const n = [...fields]; n.splice(i + 1, 0, c); onChange(n); setOpen(c.id) }} className="inline-flex h-9 items-center gap-1 rounded-lg border px-2 text-xs"><Copy className="h-3.5 w-3.5" />{L('Copy', 'نسخة')}</button>
                    <button type="button" onClick={() => onChange(fields.filter((x) => x.id !== f.id))} className="ms-auto inline-flex h-9 items-center gap-1 rounded-lg border border-rose-200 px-2 text-xs text-rose-600"><Trash2 className="h-3.5 w-3.5" />{L('Remove', 'شيل')}</button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={() => setAdding(true)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border-2 border-dashed border-indigo-300 font-semibold text-indigo-700 active:scale-[0.99]"><Plus className="h-4 w-4" />{L('Add a question', 'ضيف سؤال')}</button>
        {fields.length > 0 && <button type="button" onClick={() => { const s = Math.max(...fields.map((x) => x.step)) + 1; const t = { id: newId('TEXT_BLOCK'), type: 'TEXT_BLOCK', labelEn: '', labelAr: '', required: false, step: s } as FormField; onChange([...fields, t]); setOpen(t.id) }} className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-4 text-sm text-slate-700">{L('+ New step', '+ خطوة جديدة')}</button>}
      </div>
      <BottomSheet open={adding} onClose={() => setAdding(false)} title={L('Question type', 'نوع السؤال')}>
        <div className="grid grid-cols-2 gap-2">
          {FIELD_TYPES.map((t) => (
            <button key={t} type="button" onClick={() => add(t)} className="flex min-h-14 items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-start text-sm active:scale-[0.98]">
              <span className="text-xl">{TYPE_LABEL[t][2]}</span><span>{L(TYPE_LABEL[t][0], TYPE_LABEL[t][1])}</span>
            </button>
          ))}
        </div>
      </BottomSheet>
    </div>
  )
}

function OptionsEditor({ f, set }: { f: FormField; set: (p: Partial<FormField>) => void }) {
  const opts = f.options ?? []
  const upd = (i: number, p: Partial<(typeof opts)[number]>) => set({ options: opts.map((o, j) => (j === i ? { ...o, ...p } : o)) })
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold text-slate-600">{L('Choices', 'الاختيارات')}</p>
      {opts.map((o, i) => (
        <div key={o.id} className="grid grid-cols-[1fr_1fr_auto] gap-1.5">
          <input dir="rtl" className={inp} placeholder={L('Arabic', 'عربي')} value={o.labelAr} onChange={(e) => upd(i, { labelAr: e.target.value })} />
          <input dir="ltr" className={inp} placeholder="English" value={o.labelEn} onChange={(e) => upd(i, { labelEn: e.target.value })} />
          <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => set({ options: opts.filter((_, j) => j !== i) })} className="h-10 rounded-lg border border-slate-200 px-2 text-slate-500"><Trash2 className="h-4 w-4" /></button>
          {f.type === 'IMAGE_CHOICE' && <input dir="ltr" className={`${inp} col-span-3`} placeholder={L('Picture link', 'لينك الصورة')} value={o.image ?? ''} onChange={(e) => upd(i, { image: e.target.value || null })} />}
        </div>
      ))}
      {opts.length < 40 && <button type="button" onClick={() => set({ options: [...opts, { id: `o${Date.now().toString(36)}`, labelEn: '', labelAr: '' }] })} className="text-sm font-semibold text-indigo-600">{L('+ Add a choice', '+ ضيف اختيار')}</button>}
    </div>
  )
}

function ShowIfEditor({ f, fields, set }: { f: FormField; fields: FormField[]; set: (p: Partial<FormField>) => void }) {
  const before = fields.filter((x) => x.id !== f.id && x.type !== 'TEXT_BLOCK' && x.step <= f.step && !['CONTACT', 'CHILDREN'].includes(x.type))
  if (!before.length) return null
  const c = f.showIf
  const src = before.find((x) => x.id === c?.field)
  return (
    <div className="space-y-1.5 rounded-xl bg-violet-50/60 p-2">
      <label className="flex items-center gap-1.5 text-xs font-semibold text-violet-800"><input type="checkbox" checked={!!c} onChange={(e) => set({ showIf: e.target.checked ? { field: before[0].id, op: 'filled' } : null })} />{L('Show only if…', 'يظهر بس لو…')}</label>
      {c && (
        <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-3">
          <select className={inp} value={c.field} onChange={(e) => set({ showIf: { ...c, field: e.target.value } })}>
            {before.map((x) => <option key={x.id} value={x.id}>{L(x.labelEn || x.labelAr, x.labelAr || x.labelEn) || x.id}</option>)}
          </select>
          <select className={inp} value={c.op} onChange={(e) => set({ showIf: { ...c, op: e.target.value as typeof c.op } })}>
            {SHOW_OPS.map((o) => <option key={o} value={o}>{L(OP_LABEL[o][0], OP_LABEL[o][1])}</option>)}
          </select>
          {c.op !== 'filled' && c.op !== 'empty' && (src?.options?.length ? (
            <select className={inp} value={String(c.value ?? '')} onChange={(e) => set({ showIf: { ...c, value: e.target.value } })}>
              <option value="">—</option>
              {src.options.map((o) => <option key={o.id} value={o.id}>{L(o.labelEn || o.labelAr, o.labelAr || o.labelEn)}</option>)}
            </select>
          ) : src?.type === 'YES_NO' ? (
            <select className={inp} value={String(c.value ?? '')} onChange={(e) => set({ showIf: { ...c, value: e.target.value } })}><option value="true">{L('Yes', 'أيوه')}</option><option value="false">{L('No', 'لأ')}</option></select>
          ) : (
            <input className={inp} value={String(c.value ?? '')} onChange={(e) => set({ showIf: { ...c, value: ['gte', 'lte'].includes(c.op) ? Number(e.target.value) : e.target.value } })} />
          ))}
        </div>
      )}
    </div>
  )
}
