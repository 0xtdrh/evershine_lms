'use client'

/**
 * 9-ب batch 3 (10/12): certificate designer (S665 / S666 / S667 / S682 / S693).
 * A design = type + scope (company / branch / track / course / level) + language + 1-3 signatures + FRONT and an optional
 * BACK, each a background image + fields dragged into place. The preview uses the same drawing as the print page.
 * The server refuses a design that would print wrong (lib/certificates/design.ts checkDesign / clashes).
 * API: /api/certificate-designs (+ /[id]), images: /api/certificate-assets. certificates:approve edits, read views.
 */

import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Palette, Plus, Loader2, Upload, Trash2, Star, Save, Eye } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { StatusPill } from '@/components/ui/status-pill'
import { CertificateSide } from '@/components/certificates/CertificateSide'
import { copiesOf, FIELD_KEYS, FIELD_LABELS, LANG_LABELS, LANGS, starterLayout, type FieldKey, type LayoutItem, type TemplateDesign, type PrintData } from '@/lib/certificates/design'

interface DesignRow { id: string; name: string; isDefault: boolean; design: TemplateDesign }
interface Data { designs: DesignRow[]; canEdit: boolean; hasPartners?: boolean; scopes: Record<string, { id: string; name: string }[]> }

const SAMPLE: PrintData = {
  number: 'TN-CERT-2026-00001', title: 'Robotics — Level Completion', nameAr: 'عمر أحمد محمد علي', nameEn: 'Omar Ahmed Mohamed Ali',
  course: 'Robotics', level: 'Level 1', track: 'Builders', campus: 'Hurghada', issuedOn: '2026-12-10', finalScore: 92,
}
const TYPES: [string, string, string][] = [['', 'Every type', 'كل الأنواع'], ['COMPLETION', 'Completion', 'إتمام'], ['ACHIEVEMENT', 'Achievement', 'تفوّق / تقدير'], ['PERFORMANCE', 'Performance', 'أداء'], ['BONAFIDE', 'Enrolment', 'قيد'], ['STAFF', 'Instructors', 'شهادات المدربين']]
const SCOPES: [TemplateDesign['scopeType'], string, string][] = [['COMPANY', 'Whole company', 'الشركة كلها'], ['CAMPUS', 'Branch / place', 'فرع / مكان'], ['TRACK', 'Track', 'مسار'], ['COURSE', 'Course', 'كورس'], ['LEVEL', 'Level', 'ليفل']]

const blank = (): TemplateDesign => ({
  language: 'AR', certType: null, scopeType: 'COMPANY', scopeId: null, orientation: 'landscape',
  signatures: [{ name: '', title: '' }], front: { backgroundUrl: null, layout: starterLayout('AR', 1) }, back: null,
})

async function uploadImage(file: File, kind: 'BACKGROUND' | 'SIGNATURE'): Promise<string> {
  const res = await fetch('/api/certificate-assets', { method: 'POST', headers: { 'x-kind': kind, 'Content-Type': file.type || 'application/octet-stream' }, body: file })
  const j = await res.json().catch(() => null)
  if (!res.ok || !j?.success) throw new Error(j?.error?.message ?? L('Upload failed', 'الرفع فشل'))
  return j.data.url as string
}

/** S2765: a signature saved on «Prints» goes into the design in one press. */
function SavedSigners({ onPick }: { onPick: (s: { name: string; title: string; imageUrl: string | null }) => void }) {
  const { data } = useQuery({ queryKey: ['prints'], queryFn: () => fetchApi<{ signers: { id: string; nameAr: string; titleAr: string; imageId: string | null }[]; canSet: boolean }>('/api/prints'), staleTime: 300_000, retry: false })
  if (!data?.canSet || !data.signers.length) return null
  return <div className="flex flex-wrap items-center gap-1 text-xs text-slate-600">{L('Saved:', 'المحفوظ:')}{data.signers.map((s) => <button key={s.id} type="button" className="min-h-11 rounded-full border border-slate-200 bg-white px-3 font-semibold text-indigo-700" onClick={() => onPick({ name: s.nameAr, title: s.titleAr, imageUrl: s.imageId ? `/api/certificate-assets/${s.imageId}` : null })}>{s.nameAr}</button>)}</div>
}

export default function CertificateDesignerPage() {
  useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['cert-designs'], queryFn: () => fetchApi<Data>('/api/certificate-designs') })
  const [editing, setEditing] = useState<{ id?: string; name: string; isDefault: boolean; design: TemplateDesign } | null>(null)
  const act = useMutation({
    mutationFn: (x: { method: string; url: string; body?: unknown }) => fetchApi(x.url, { method: x.method, body: x.body ? JSON.stringify(x.body) : undefined }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['cert-designs'] }),
    onError: (e: Error) => notify.error(e.message),
  })
  const d = q.data
  return (
    <PageFrame phoneBar>
      <PageHeader icon={Palette} title={L('Certificate designs', 'تصميم الشهادات')}
        help={L('One design per certificate type and scope. The most specific one prints: level > course > track > branch > company.', 'تصميم لكل نوع شهادة ونطاق. الأدق هو اللي بيتطبع: الليفل ← الكورس ← المسار ← الفرع ← الشركة.')}
        primary={d?.canEdit && !editing ? { label: L('New design', 'تصميم جديد'), icon: Plus, onClick: () => setEditing({ name: '', isDefault: !d?.designs.length, design: blank() }) } : undefined}
        more={[{ label: L('All certificates', 'كل الشهادات'), href: '/dashboard/certificates/manage' }]} />
      {editing ? (
        <Editor value={editing} data={d!} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); qc.invalidateQueries({ queryKey: ['cert-designs'] }) }} />
      ) : q.isLoading ? <div className="flex justify-center py-16"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
        : !d?.designs.length ? (
          <p className="rounded-xl border border-dashed border-slate-200 p-10 text-center text-sm text-slate-500">
            {L('No design yet — certificates print on a clean built-in frame until you add one.', 'مفيش تصميم لسه — الشهادات بتتطبع على إطار بسيط جاهز لحد ما تضيف واحد.')}
          </p>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3" data-testid="designs">
            {d.designs.map((t) => {
              const scope = SCOPES.find((s) => s[0] === t.design.scopeType)!
              const scopeName = t.design.scopeId ? d.scopes[t.design.scopeType]?.find((o) => o.id === t.design.scopeId)?.name : null
              const type = TYPES.find((x) => x[0] === (t.design.certType ?? ''))!
              return (
                <div key={t.id} className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <div className="aspect-[297/210] bg-slate-50">
                    <CertificateSide side={copiesOf(t.design)[0].front} design={copiesOf(t.design)[0]} data={SAMPLE} qr={null} unit="cqh" />
                  </div>
                  <div className="space-y-2 p-3 text-sm">
                    <p className="font-semibold text-slate-900">{t.name}</p>
                    <div className="flex flex-wrap gap-1">
                      {t.isDefault ? <StatusPill tone="good">{L('Default', 'الأساسي')}</StatusPill> : null}
                      <StatusPill tone="neutral">{L(scope[1], scope[2])}{scopeName ? `: ${scopeName}` : ''}</StatusPill>
                      <StatusPill tone="neutral">{L(type[1], type[2])}</StatusPill>
                      <StatusPill tone="neutral">{L(LANG_LABELS[t.design.language][0], LANG_LABELS[t.design.language][1])}</StatusPill>
                      {t.design.back ? <StatusPill tone="new">{L('Front + back', 'وش وضهر')}</StatusPill> : null}
                      <StatusPill tone="neutral">{L(`${t.design.signatures.length} signatures`, `${t.design.signatures.length} توقيع`)}</StatusPill>
                      {/* S1338 (owner 18/12): a partner child's certificate prints «in cooperation with <school>» only where the design places it */}
                      {d.hasPartners && ![...t.design.front.layout, ...(t.design.back?.layout ?? [])].some((f) => f.key === 'partnerLine') ? <StatusPill tone="wait">{L('No «in cooperation with» line — partner children print without it', 'مافيهوش سطر «بالتعاون مع» — شهادات أطفال الشركاء هتطلع من غيره')}</StatusPill> : null}
                    </div>
                    {d.canEdit ? (
                      <div className="flex flex-wrap gap-2">
                        <button type="button" className="min-h-11 rounded-xl border px-3 hover:bg-slate-50" onClick={() => setEditing({ id: t.id, name: t.name, isDefault: t.isDefault, design: t.design })}>{L('Edit', 'تعديل')}</button>
                        {!t.isDefault ? <button type="button" disabled={act.isPending} className="inline-flex min-h-11 items-center gap-1 rounded-xl border px-3 hover:bg-slate-50" onClick={() => act.mutate({ method: 'PATCH', url: `/api/certificate-designs/${t.id}`, body: { isDefault: true } })}><Star className="h-4 w-4" />{L('Make default', 'خليه الأساسي')}</button> : null}
                        {!t.isDefault ? <button type="button" disabled={act.isPending} className="inline-flex min-h-11 items-center gap-1 rounded-xl px-3 text-red-600 hover:bg-red-50" onClick={() => act.mutate({ method: 'DELETE', url: `/api/certificate-designs/${t.id}` })}><Trash2 className="h-4 w-4" />{L('Retire', 'وقّفه')}</button> : null}
                      </div>
                    ) : null}
                  </div>
                </div>
              )
            })}
          </div>
        )}
    </PageFrame>
  )
}

function Editor({ value, data, onClose, onSaved }: { value: { id?: string; name: string; isDefault: boolean; design: TemplateDesign }; data: Data; onClose: () => void; onSaved: () => void }) {
  const [name, setName] = useState(value.name)
  const [isDefault, setIsDefault] = useState(value.isDefault)
  const [design, setDesign] = useState<TemplateDesign>(value.design)
  const [sideKey, setSideKey] = useState<'front' | 'back'>('front')
  const [sel, setSel] = useState<number | null>(null)
  // S890: a design that prints two certificates shows one copy at a time (the English one may have its own picture)
  const [copy, setCopy] = useState<0 | 1>(0)
  const two = design.language === 'TWO'
  const shown = copiesOf(design)[two ? copy : 0]
  const [busy, setBusy] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const drag = useRef<{ i: number; dx: number; dy: number } | null>(null)
  const side = sideKey === 'front' ? design.front : design.back ?? { backgroundUrl: null, layout: [] }
  const setSide = (s: typeof side) => setDesign((d) => (sideKey === 'front' ? { ...d, front: s } : { ...d, back: s }))
  const setItem = (i: number, patch: Partial<LayoutItem>) => setSide({ ...side, layout: side.layout.map((f, k) => (k === i ? { ...f, ...patch } : f)) })

  useEffect(() => {
    const move = (e: PointerEvent) => {
      if (!drag.current || !box.current) return
      const r = box.current.getBoundingClientRect()
      const x = Math.min(100, Math.max(0, ((e.clientX - r.left) / r.width) * 100 - drag.current.dx))
      const y = Math.min(100, Math.max(0, ((e.clientY - r.top) / r.height) * 100 - drag.current.dy))
      setItem(drag.current.i, { x: Math.round(x * 10) / 10, y: Math.round(y * 10) / 10 })
    }
    const up = () => { drag.current = null }
    window.addEventListener('pointermove', move)
    window.addEventListener('pointerup', up)
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up) }
  })

  const startDrag = (i: number, e: React.PointerEvent) => {
    e.preventDefault()
    setSel(i)
    const r = box.current!.getBoundingClientRect()
    const f = side.layout[i]
    drag.current = { i, dx: ((e.clientX - r.left) / r.width) * 100 - f.x, dy: ((e.clientY - r.top) / r.height) * 100 - f.y }
  }

  const upload = async (file: File | undefined, kind: 'BACKGROUND' | 'SIGNATURE', sig?: number) => {
    if (!file) return
    setBusy(true)
    try {
      const url = await uploadImage(file, kind)
      if (kind === 'BACKGROUND') setSide(two && copy === 1 ? { ...side, backgroundUrlEn: url } : { ...side, backgroundUrl: url })
      else setDesign((d) => ({ ...d, signatures: d.signatures.map((s, k) => (k === sig ? { ...s, imageUrl: url } : s)) }))
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }

  const save = async () => {
    setBusy(true)
    try {
      await fetchApi(value.id ? `/api/certificate-designs/${value.id}` : '/api/certificate-designs', { method: value.id ? 'PUT' : 'POST', body: JSON.stringify({ name, isDefault, design }) })
      notify.success(L('Design saved', 'اتحفظ التصميم'))
      onSaved()
    } catch (e) {
      notify.error(String((e as Error).message).split(' | ').reverse()[0])
    } finally { setBusy(false) }
  }

  const sel_ = 'min-h-11 w-full rounded-xl border border-slate-200 bg-white px-2 text-sm'
  const selected = sel != null ? side.layout[sel] : null
  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_320px]" data-testid="designer">
      <div className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => { setSideKey('front'); setSel(null) }} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${sideKey === 'front' ? 'bg-indigo-600 text-white' : 'border'}`}>{L('Front', 'الوش')}</button>
          <button type="button" onClick={() => { setSideKey('back'); setSel(null); if (!design.back) setDesign((d) => ({ ...d, back: { backgroundUrl: null, layout: [] } })) }} className={`min-h-11 rounded-xl px-4 text-sm font-semibold ${sideKey === 'back' ? 'bg-indigo-600 text-white' : 'border'}`}>{L('Back', 'الضهر')}{design.back ? '' : L(' (off)', ' (مقفول)')}</button>
          {design.back && sideKey === 'back' ? <button type="button" onClick={() => { setDesign((d) => ({ ...d, back: null })); setSideKey('front') }} className="min-h-11 rounded-xl px-3 text-sm text-red-600 hover:bg-red-50">{L('No back', 'من غير ضهر')}</button> : null}
          <label className="inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-xl border px-3 text-sm hover:bg-slate-50">
            <Upload className="h-4 w-4" />{L(`Upload the ${sideKey} image`, sideKey === 'front' ? 'ارفع صورة الوش' : 'ارفع صورة الضهر')}
            <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0], 'BACKGROUND')} />
          </label>
          {two ? (['نسخة عربي', 'نسخة إنجليزي'] as const).map((ar, k) => (
            <button key={k} type="button" onClick={() => setCopy(k as 0 | 1)} className={`min-h-11 rounded-xl px-3 text-sm ${copy === k ? 'bg-slate-800 text-white' : 'border'}`}>{L(k ? 'English copy' : 'Arabic copy', ar)}</button>
          )) : null}
          {busy ? <Loader2 className="h-5 w-5 animate-spin self-center text-slate-400" /> : null}
        </div>
        <div ref={box} className={`relative w-full overflow-hidden rounded-xl border border-slate-300 bg-white ${design.orientation === 'landscape' ? 'aspect-[297/210]' : 'mx-auto aspect-[210/297] max-w-md'}`}>
          <CertificateSide side={sideKey === 'front' ? shown.front : shown.back ?? side} design={shown} data={SAMPLE} qr={null} unit="cqh" plain={!side.backgroundUrl} onItemPointerDown={startDrag} selected={sel} />
        </div>
        <p className="text-xs text-slate-500">{L('Drag a field to move it; tap it to change its size and colour. Sample data shown.', 'اسحب الخانة علشان تحرّكها، ودوس عليها تغيّر حجمها ولونها. البيانات دي مثال.')}</p>
        <div className="flex flex-wrap gap-2">
          <select className="min-h-11 rounded-xl border px-2 text-sm" value="" onChange={(e) => { const k = e.target.value as FieldKey; if (!k) return; setSide({ ...side, layout: [...side.layout, { key: k, x: 50, y: 50, size: k === 'qrCode' ? 14 : k.startsWith('signature') ? 9 : 3, color: '#0f172a', align: 'center', bold: false, ...(k === 'text' ? { text: L('Text', 'نص') } : {}) }] }); setSel(side.layout.length) }} aria-label={L('Add a field', 'ضيف خانة')}>
            <option value="">{L('+ Add a field…', '+ ضيف خانة…')}</option>
            {FIELD_KEYS.map((k) => <option key={k} value={k}>{L(FIELD_LABELS[k][0], FIELD_LABELS[k][1])}</option>)}
          </select>
        </div>
      </div>

      <div className="space-y-3 rounded-xl border border-slate-200 bg-white p-3 text-sm">
        <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Design name', 'اسم التصميم')}</span>
          <input value={name} onChange={(e) => setName(e.target.value)} className={sel_} /></label>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Type', 'النوع')}</span>
            <select value={design.certType ?? ''} onChange={(e) => setDesign({ ...design, certType: e.target.value || null })} className={sel_}>{TYPES.map((t) => <option key={t[0]} value={t[0]}>{L(t[1], t[2])}</option>)}</select></label>
          <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Language', 'اللغة')}</span>
            <select value={design.language} onChange={(e) => setDesign({ ...design, language: e.target.value as TemplateDesign['language'] })} className={sel_}>{LANGS.map((l) => <option key={l} value={l}>{L(LANG_LABELS[l][0], LANG_LABELS[l][1])}</option>)}</select></label>
          <label className="block space-y-1"><span className="text-xs text-slate-500">{L('For', 'لـ')}</span>
            <select value={design.scopeType} onChange={(e) => setDesign({ ...design, scopeType: e.target.value as TemplateDesign['scopeType'], scopeId: null })} className={sel_}>{SCOPES.map((t) => <option key={t[0]} value={t[0]}>{L(t[1], t[2])}</option>)}</select></label>
          {design.scopeType !== 'COMPANY' ? (
            <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Which', 'أنهي')}</span>
              <select value={design.scopeId ?? ''} onChange={(e) => setDesign({ ...design, scopeId: e.target.value || null })} className={sel_}><option value="">{L('Pick…', 'اختار…')}</option>{(data.scopes[design.scopeType] ?? []).map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}</select></label>
          ) : (
            <label className="block space-y-1"><span className="text-xs text-slate-500">{L('Page', 'الورقة')}</span>
              <select value={design.orientation} onChange={(e) => setDesign({ ...design, orientation: e.target.value as 'landscape' | 'portrait' })} className={sel_}><option value="landscape">{L('A4 landscape', 'A4 بالعرض')}</option><option value="portrait">{L('A4 portrait', 'A4 بالطول')}</option></select></label>
          )}
        </div>
        <label className="flex items-center gap-2"><input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} className="h-5 w-5" />{L('Default design (when nothing more specific fits)', 'التصميم الأساسي (لما مفيش تصميم أدق)')}</label>

        <div className="space-y-2 border-t pt-3">
          <p className="font-semibold">{L('Signatures (1 to 3)', 'التوقيعات (من 1 لـ 3)')}</p>
          {design.signatures.map((s, k) => (
            <div key={k} className="space-y-1 rounded-lg bg-slate-50 p-2">
              <div className="flex gap-1">
                <input value={s.name} onChange={(e) => setDesign({ ...design, signatures: design.signatures.map((x, j) => (j === k ? { ...x, name: e.target.value } : x)) })} placeholder={L('Name', 'الاسم')} className={sel_} />
                <button type="button" onClick={() => setDesign({ ...design, signatures: design.signatures.filter((_, j) => j !== k) })} className="min-h-11 rounded-xl px-2 text-red-600" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>
              </div>
              <input value={s.title} onChange={(e) => setDesign({ ...design, signatures: design.signatures.map((x, j) => (j === k ? { ...x, title: e.target.value } : x)) })} placeholder={L('Title (e.g. CEO)', 'الصفة (مثلاً المدير التنفيذي)')} className={sel_} />
              <SavedSigners onPick={(x) => setDesign({ ...design, signatures: design.signatures.map((y, j) => (j === k ? x : y)) })} />
              <label className="inline-flex cursor-pointer items-center gap-1 text-xs text-indigo-700"><Upload className="h-3.5 w-3.5" />{s.imageUrl ? L('Change the signature image', 'غيّر صورة التوقيع') : L('Upload the signature image (PNG, clear background)', 'ارفع صورة التوقيع (PNG خلفيتها شفافة)')}
                <input type="file" accept="image/png,image/jpeg,image/webp" className="hidden" onChange={(e) => upload(e.target.files?.[0], 'SIGNATURE', k)} /></label>
            </div>
          ))}
          {design.signatures.length < 3 ? <button type="button" onClick={() => setDesign({ ...design, signatures: [...design.signatures, { name: '', title: '' }] })} className="inline-flex min-h-11 items-center gap-1 rounded-xl border px-3"><Plus className="h-4 w-4" />{L('Add a signature', 'ضيف توقيع')}</button> : null}
        </div>

        {selected ? (
          <div className="space-y-2 border-t pt-3">
            <p className="font-semibold">{L(FIELD_LABELS[selected.key][0], FIELD_LABELS[selected.key][1])}</p>
            {selected.key === 'text' ? <input value={selected.text ?? ''} onChange={(e) => setItem(sel!, { text: e.target.value })} className={sel_} placeholder="{name} {course} {level} {date}" /> : null}
            {selected.key === 'text' && design.language !== 'AR' ? <p className="text-xs text-slate-500">{L('Two languages: write English || Arabic', 'للغتين: اكتب الإنجليزي وبعده || وبعده العربي')}</p> : null}
            <label className="block text-xs text-slate-500">{L('Size', 'الحجم')} {selected.size}
              <input type="range" min={0.8} max={selected.key === 'qrCode' || selected.key.startsWith('signature') ? 30 : 12} step={0.1} value={selected.size} onChange={(e) => setItem(sel!, { size: Number(e.target.value) })} className="w-full" /></label>
            <div className="flex flex-wrap items-center gap-2">
              <input type="color" value={selected.color} onChange={(e) => setItem(sel!, { color: e.target.value })} className="h-11 w-14 rounded-lg border" aria-label={L('Colour', 'اللون')} />
              <select value={selected.align} onChange={(e) => setItem(sel!, { align: e.target.value as LayoutItem['align'] })} className="min-h-11 rounded-xl border px-2" aria-label={L('Align', 'المحاذاة')}>
                <option value="center">{L('Centre', 'في النص')}</option><option value="right">{L('Right edge', 'الطرف اليمين')}</option><option value="left">{L('Left edge', 'الطرف الشمال')}</option>
              </select>
              <label className="flex items-center gap-1"><input type="checkbox" checked={selected.bold} onChange={(e) => setItem(sel!, { bold: e.target.checked })} className="h-5 w-5" />{L('Bold', 'عريض')}</label>
              <button type="button" onClick={() => { setSide({ ...side, layout: side.layout.filter((_, k) => k !== sel) }); setSel(null) }} className="min-h-11 rounded-xl px-2 text-red-600 hover:bg-red-50">{L('Remove field', 'شيل الخانة')}</button>
            </div>
          </div>
        ) : null}

        <div className="flex flex-wrap gap-2 border-t pt-3">
          <button type="button" disabled={busy} onClick={save} className="tn-press inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-indigo-600 px-4 font-semibold text-white disabled:opacity-50"><Save className="h-4 w-4" />{L('Save', 'احفظ')}</button>
          <button type="button" onClick={onClose} className="min-h-11 rounded-xl border px-4">{L('Cancel', 'إلغاء')}</button>
          <span className="inline-flex items-center gap-1 text-xs text-slate-500"><Eye className="h-3.5 w-3.5" />{L('Saving checks it prints right', 'الحفظ بيتأكد إنها هتتطبع صح')}</span>
        </div>
      </div>
    </div>
  )
}
