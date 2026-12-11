'use client'

/**
 * Partners B1: add a body in 3 steps — (1) who it is and how we work together, (2) its place, programmes and the few
 * switches, (3) its people. The simple case is three screens of taps; the complicated things stay behind closed switches.
 * Saves with POST /api/partners/wizard and shows the one-time password links of the people.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Copy, Loader2, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { PARTNER_KINDS, type PartnerKind } from '@/lib/partners/rules'
import { kindLabel } from '@/components/partners/bits'
import { CATEGORIES, CATEGORY_LABELS, COOP_LABELS, COOPS, ROLE_LABELS, SHAPE_LABELS, shapesFor, teaches, type Category, type Coop, type PartnerRole, type Shape } from '@/lib/partner-portal/rules'

interface Form {
  category: Category | null; kind: PartnerKind; name: string; contactName: string; contactPhone: string; coops: Coop[]
  placeName: string; placeAddress: string
  programmes: { name: string; shape: Shape }[]
  switches: { showTrainerName: boolean; noNames: boolean; official: boolean; seasonal: boolean }
  people: { name: string; phone: string; role: PartnerRole }[]
}
const KIND_OF: Record<Category, PartnerKind> = { EDUCATION: 'CENTER', TOURISM: 'OTHER', SPORT: 'OTHER', COMPANY: 'COMPANY', COMMUNITY: 'NGO', GOVERNMENT: 'GOVERNMENT', INTERNATIONAL: 'NGO', GROWTH: 'ACADEMY' }
const start: Form = { category: null, kind: 'CENTER', name: '', contactName: '', contactPhone: '', coops: [], placeName: '', placeAddress: '', programmes: [], switches: { showTrainerName: false, noNames: false, official: false, seasonal: false }, people: [{ name: '', phone: '', role: 'MANAGER' }] }
const Pick = ({ on, onClick, title, hint }: { on: boolean; onClick: () => void; title: string; hint?: string }) => (
  <button type="button" onClick={onClick} aria-pressed={on} className={`rounded-xl border p-2.5 text-start text-sm transition ${on ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white hover:border-slate-300'}`}>
    <b className="block text-slate-900">{title}</b>{hint && <span className="text-xs text-slate-500">{hint}</span>}
  </button>
)

export function PartnerWizard({ onClose }: { onClose: () => void }) {
  const qc = useQueryClient()
  const [step, setStep] = useState(1)
  const [f, setF] = useState<Form>(start)
  const [done, setDone] = useState<{ id: string; links: { name: string; role: string; path: string }[]; warnings: string[] } | null>(null)
  const save = useMutation({
    mutationFn: () => fetchApi<NonNullable<typeof done>>('/api/partners/wizard', {
      method: 'POST',
      body: JSON.stringify({
        name: f.name, kind: f.kind, category: f.category, coops: f.coops, contactName: f.contactName, contactPhone: f.contactPhone,
        place: teaches(f.coops) && f.placeName.trim() ? { name: f.placeName, address: f.placeAddress } : null,
        programmes: f.programmes.filter((p) => p.name.trim().length >= 2), switches: f.switches,
        people: f.people.filter((p) => p.name.trim().length >= 2),
      }),
    }),
    onSuccess: (r) => { setDone(r); qc.invalidateQueries({ queryKey: ['partners'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const pickCategory = (c: Category) => setF({ ...f, category: c, kind: KIND_OF[c], coops: f.coops.length ? f.coops : [CATEGORY_LABELS[c].coops[0]] })
  const toggleCoop = (c: Coop) => setF({ ...f, coops: f.coops.includes(c) ? f.coops.filter((x) => x !== c) : [...f.coops, c] })
  const ok1 = !!f.category && f.name.trim().length >= 2 && f.coops.length > 0
  const shapes = shapesFor(f.coops)
  const copy = async (t: string) => { try { await navigator.clipboard.writeText(t); notify.success(L('Copied', 'اتنسخ')) } catch { /* on screen */ } }

  if (done) return (
    <Card><CardContent className="space-y-3 p-4 text-sm">
      <p className="font-bold text-emerald-800">{L('The partner is added.', 'الجهة اتضافت.')}</p>
      {done.links.length > 0 && (
        <div className="space-y-2">
          <p className="text-slate-700">{L('Send each person their link (shown once). They choose their own password.', 'ابعت لكل شخص اللينك بتاعه (بيظهر مرة واحدة). هو اللي بيختار الباسورد.')}</p>
          {done.links.map((l) => { const url = `${window.location.origin}${l.path}`; return (
            <div key={l.path} className="rounded-lg border border-slate-200 p-2">
              <p className="font-semibold">{l.name} <span className="text-xs font-normal text-slate-500">{L(ROLE_LABELS[l.role as PartnerRole]?.en ?? l.role, ROLE_LABELS[l.role as PartnerRole]?.ar ?? l.role)}</span></p>
              <p className="break-all text-xs" dir="ltr">{url}</p>
              <Button size="sm" variant="outline" className="mt-1 h-8" onClick={() => copy(url)}><Copy className="me-1 h-3.5 w-3.5" />{L('Copy', 'انسخ')}</Button>
            </div>
          ) })}
        </div>
      )}
      {done.warnings.length > 0 && <ul className="list-disc space-y-0.5 ps-5 text-amber-800">{done.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>}
      <p className="text-slate-600">{L('Next: write the money deal and the contract, then finish the check before the start.', 'الخطوة الجاية: اكتب الاتفاق المالي والعقد، وبعدها كمّل «الفحص قبل البداية».')}</p>
      <div className="flex gap-2">
        <Link href={`/dashboard/partners/${done.id}`} className="inline-flex h-9 items-center rounded-md bg-indigo-600 px-3 text-sm font-semibold text-white">{L('Open the partner', 'افتح الجهة')}</Link>
        <Button size="sm" variant="outline" className="h-9" onClick={onClose}>{L('Close', 'اقفل')}</Button>
      </div>
    </CardContent></Card>
  )

  return (
    <Card><CardContent className="space-y-4 p-4">
      <div className="flex items-center gap-2 text-xs font-semibold text-slate-500">
        {[L('Who?', 'مين؟'), L('What do we give?', 'بنقدّم إيه؟'), L('Who signs in?', 'مين بيدخل؟')].map((t, i) => (
          <span key={t} className={`flex items-center gap-1.5 rounded-full px-2.5 py-1 ${step === i + 1 ? 'bg-indigo-600 text-white' : step > i + 1 ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100'}`}>{i + 1}. {t}</span>
        ))}
      </div>

      {step === 1 && (
        <div className="space-y-3">
          <div><p className="mb-1.5 text-sm font-bold text-slate-900">{L('What kind of body?', 'الجهة نوعها إيه؟')}</p>
            <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">{CATEGORIES.map((c) => <Pick key={c} on={f.category === c} onClick={() => pickCategory(c)} title={L(CATEGORY_LABELS[c].en, CATEGORY_LABELS[c].ar)} hint={CATEGORY_LABELS[c].examplesAr} />)}</div></div>
          {f.category && (
            <>
              <div className="grid gap-2 sm:grid-cols-2">
                <label className="space-y-1 text-xs text-slate-600"><span>{L('Name', 'اسم الجهة')}</span><Input className="h-10" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
                <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Type', 'النوع')}</span>
                  <select className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value as PartnerKind })}>{PARTNER_KINDS.map((k) => <option key={k} value={k}>{kindLabel(k)}</option>)}</select></label>
                <label className="space-y-1 text-xs text-slate-600"><span>{L('Contact person', 'الشخص المسؤول')}</span><Input className="h-10" value={f.contactName} onChange={(e) => setF({ ...f, contactName: e.target.value })} /></label>
                <label className="space-y-1 text-xs text-slate-600"><span>{L('Phone', 'التليفون')}</span><Input className="h-10" dir="ltr" inputMode="tel" value={f.contactPhone} onChange={(e) => setF({ ...f, contactPhone: e.target.value })} /></label>
              </div>
              <div><p className="mb-1.5 text-sm font-bold text-slate-900">{L('How do we work together? (one or more)', 'بنتعاون إزاي؟ (واحد أو أكتر)')}</p>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{COOPS.map((c) => <Pick key={c} on={f.coops.includes(c)} onClick={() => toggleCoop(c)} title={`${L(COOP_LABELS[c].en, COOP_LABELS[c].ar)}${CATEGORY_LABELS[f.category!].coops.includes(c) ? ' ★' : ''}`} hint={COOP_LABELS[c].hintAr} />)}</div>
                <p className="mt-1 text-xs text-slate-500">{L('★ = usual for this kind of body', '★ = المعتاد مع النوع ده')}</p></div>
            </>
          )}
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          {teaches(f.coops) && (
            <div className="grid gap-2 sm:grid-cols-2">
              <label className="space-y-1 text-xs text-slate-600"><span>{L('Place name (where the sessions happen)', 'اسم المكان (اللي فيه الحصص)')}</span><Input className="h-10" value={f.placeName} placeholder={f.name} onChange={(e) => setF({ ...f, placeName: e.target.value })} /></label>
              <label className="space-y-1 text-xs text-slate-600"><span>{L('Address', 'العنوان')}</span><Input className="h-10" value={f.placeAddress} onChange={(e) => setF({ ...f, placeAddress: e.target.value })} /></label>
            </div>
          )}
          {shapes.length === 0 && <p className="rounded-xl bg-slate-50 p-3 text-sm text-slate-600">{L('A referral body needs nothing here: it gets a link, and every family that registers from it is counted.', 'جهة الترشيح مش محتاجة حاجة هنا: بتاخد لينك، وأي عيلة تسجّل منه بتتحسب ليها.')}</p>}
          <div className={shapes.length ? '' : 'hidden'}><p className="mb-1.5 text-sm font-bold text-slate-900">{L('Programmes (tap to add)', 'البرامج (اضغط علشان تضيف)')}</p>
            <div className="flex flex-wrap gap-2">{shapes.map((s) => <button key={s} type="button" onClick={() => setF({ ...f, programmes: [...f.programmes, { name: SHAPE_LABELS[s].ar, shape: s }] })} className="rounded-full border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 hover:border-indigo-400"><Plus className="me-1 inline h-3.5 w-3.5" />{L(SHAPE_LABELS[s].en, SHAPE_LABELS[s].ar)}</button>)}</div>
            {f.programmes.length > 0 && (
              <ul className="mt-2 space-y-1.5">{f.programmes.map((p, i) => (
                <li key={i} className="flex items-center gap-2">
                  <Input className="h-9 flex-1" value={p.name} onChange={(e) => setF({ ...f, programmes: f.programmes.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
                  <span className="hidden shrink-0 text-xs text-slate-500 sm:inline">{L(SHAPE_LABELS[p.shape].en, SHAPE_LABELS[p.shape].ar)}</span>
                  <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setF({ ...f, programmes: f.programmes.filter((_, j) => j !== i) })} className="rounded-md p-2 text-slate-500 hover:bg-slate-100"><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}</ul>
            )}
          </div>
          <details className="rounded-xl border border-slate-200 p-2.5 text-sm">
            <summary className="cursor-pointer font-semibold text-slate-700">{L('Special cases (closed unless needed)', 'حالات خاصة (مقفولة لو مش محتاجها)')}</summary>
            <div className="mt-2 grid gap-1.5 sm:grid-cols-2">
              {([['showTrainerName', L('The partner sees the instructor’s first name', 'الشريك يشوف الاسم الأول للمدرب')], ['noNames', L('Children without names (numbers only)', 'الأطفال من غير أسماء (أرقام بس)')], ['official', L('Official body (tax invoice, payment order)', 'جهة رسمية (فاتورة ضريبية، أمر دفع)')], ['seasonal', L('Seasonal (works part of the year)', 'موسمي (بيشتغل جزء من السنة)')]] as const).map(([k, label]) => (
                <label key={k} className="flex items-center gap-2"><input type="checkbox" checked={f.switches[k]} onChange={(e) => setF({ ...f, switches: { ...f.switches, [k]: e.target.checked } })} />{label}</label>
              ))}
            </div>
          </details>
        </div>
      )}

      {step === 3 && (
        <div className="space-y-2">
          <p className="text-sm text-slate-600">{L('Each person gets a one-time link to choose a password. You can add more later.', 'كل شخص بياخد لينك لمرة واحدة يختار منه الباسورد. تقدر تضيف غيرهم بعدين.')}</p>
          {f.people.map((p, i) => (
            <div key={i} className="grid gap-2 rounded-xl border border-slate-200 p-2 sm:grid-cols-[1fr_1fr_auto_auto]">
              <Input className="h-10" placeholder={L('Name', 'الاسم')} value={p.name} onChange={(e) => setF({ ...f, people: f.people.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)) })} />
              <Input className="h-10" dir="ltr" inputMode="tel" placeholder={L('Mobile', 'الموبايل')} value={p.phone} onChange={(e) => setF({ ...f, people: f.people.map((x, j) => (j === i ? { ...x, phone: e.target.value } : x)) })} />
              <select className="h-10 rounded-md border border-slate-300 bg-white px-2 text-sm" value={p.role} onChange={(e) => setF({ ...f, people: f.people.map((x, j) => (j === i ? { ...x, role: e.target.value as PartnerRole } : x)) })}>
                {(['MANAGER', 'COORDINATOR', 'VIEWER'] as const).map((r) => <option key={r} value={r}>{L(ROLE_LABELS[r].en, ROLE_LABELS[r].ar)} — {ROLE_LABELS[r].hintAr}</option>)}
              </select>
              <button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setF({ ...f, people: f.people.filter((_, j) => j !== i) })} className="rounded-md p-2 text-slate-500 hover:bg-slate-100"><Trash2 className="h-4 w-4" /></button>
            </div>
          ))}
          <Button size="sm" variant="outline" onClick={() => setF({ ...f, people: [...f.people, { name: '', phone: '', role: 'COORDINATOR' }] })}><Plus className="me-1 h-4 w-4" />{L('Another person', 'شخص كمان')}</Button>
        </div>
      )}

      <div className="flex flex-wrap justify-between gap-2 border-t border-slate-100 pt-3">
        <Button size="sm" variant="outline" onClick={() => (step === 1 ? onClose() : setStep(step - 1))}>{step === 1 ? L('Cancel', 'إلغاء') : L('Back', 'رجوع')}</Button>
        {step < 3
          ? <Button size="sm" disabled={step === 1 && !ok1} onClick={() => { if (step === 1 && teaches(f.coops) && !f.placeName) setF({ ...f, placeName: f.name }); setStep(step + 1) }}>{L('Next', 'التالي')}</Button>
          : <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Add the partner', 'ضيف الجهة')}</Button>}
      </div>
    </CardContent></Card>
  )
}
