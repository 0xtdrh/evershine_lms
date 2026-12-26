'use client'

/** One package: name, for whom, price, features. What the family will read is written under every feature while it is typed. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { COLORS, DUTY_ROLES, DUTY_ROLE_LABEL, featureText, levelPrice, PACKAGE_SCOPES, PER_LABEL, READY, SCOPE_LABEL, type Feature } from '@/lib/family-packages/rules'
import type { PackageRow } from '@/lib/family-packages/engine'
import { TONE } from './PackagePick'

const box = 'h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm'
const n = (v: string) => (v.trim() === '' ? undefined : Number(v))

export function PackageEditor({ row, canCost, onClose, onSaved }: { row: Partial<PackageRow> | null; canCost: boolean; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: row?.name ?? '', nameAr: row?.nameAr ?? '', color: row?.color ?? 'sky', aboutAr: row?.aboutAr ?? '', about: row?.about ?? '', scopeType: row?.scopeType ?? 'ALL', scopeId: row?.scopeId ?? '', monthly: row?.monthly?.toString() ?? '', levelPct: row?.levelPct?.toString() ?? '', freeEvery: row?.freeEvery?.toString() ?? '' })
  const [features, setFeatures] = useState<Feature[]>(row?.features ?? [])
  const [busy, setBusy] = useState(false)
  const { data: scopes } = useQuery({ queryKey: ['family-packages-scopes'], queryFn: () => fetchApi<Record<string, { id: string; name: string }[]>>('/api/family-packages?scopes=1') })
  const set = (i: number, v: Partial<Feature>) => setFeatures((list) => list.map((x, k) => (k === i ? ({ ...x, ...v } as Feature) : x)))
  const needsId = !['ALL', 'PARTNERS'].includes(f.scopeType), monthly = Number(f.monthly) || 0
  const missing = READY.filter((r) => !features.some((x) => x.key === r.key))

  const save = async () => {
    setBusy(true)
    try {
      await fetchApi(row?.id ? `/api/family-packages/${row.id}` : '/api/family-packages', { method: row?.id ? 'PUT' : 'POST', body: JSON.stringify({ ...f, scopeId: needsId ? f.scopeId : null, monthly, levelPct: n(f.levelPct) ?? null, freeEvery: n(f.freeEvery) ?? null, features }) })
      notify.success(L('Saved', 'اتحفظت')); onSaved()
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] sm:max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{row?.id ? L('Edit the package', 'عدّل الباقة') : L('New package', 'باقة جديدة')}</DialogTitle></DialogHeader>
        <div className="space-y-4 text-sm">
          {row?.status === 'PUBLISHED' && <p className="rounded-xl bg-amber-50 p-2.5 text-xs text-amber-900">{L('Children already on it keep their price and features until their level ends. The change is for new ones.', 'اللي مشتركين فيها هيفضلوا على سعرهم ومميزاتهم لآخر المستوى. التعديل للجداد بس.')}</p>}
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">{L('Name in English', 'الاسم بالإنجليزي')}<Input dir="ltr" value={f.name} maxLength={60} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={L('e.g. Plus', 'مثلاً Plus')} /></label>
            <label className="space-y-1">{L('Name in Arabic', 'الاسم بالعربي')}<Input dir="rtl" value={f.nameAr} maxLength={60} onChange={(e) => setF({ ...f, nameAr: e.target.value })} placeholder="بلس" /></label>
            <label className="space-y-1 sm:col-span-2">{L('One line about it (Arabic)', 'سطر عنها')}<Input dir="rtl" value={f.aboutAr} maxLength={300} onChange={(e) => setF({ ...f, aboutAr: e.target.value })} /></label>
          </div>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={L('Colour', 'اللون')}>{COLORS.map((c) => <button key={c} type="button" role="radio" aria-checked={f.color === c} aria-label={c} onClick={() => setF({ ...f, color: c })} className={`h-9 w-9 rounded-full border-2 ${TONE[c]} ${f.color === c ? 'ring-2 ring-blue-600 ring-offset-2' : ''}`} />)}</div>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="space-y-1">{L('For whom', 'لمين')}<select className={box} value={f.scopeType} onChange={(e) => setF({ ...f, scopeType: e.target.value, scopeId: '' })}>{PACKAGE_SCOPES.map((s) => <option key={s} value={s}>{L(SCOPE_LABEL[s].en, SCOPE_LABEL[s].ar)}</option>)}</select></label>
            {needsId && <label className="space-y-1">{L('Which one', 'أنهي')}<select className={box} value={f.scopeId} onChange={(e) => setF({ ...f, scopeId: e.target.value })}><option value="">—</option>{(scopes?.[f.scopeType] ?? []).map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select></label>}
          </div>
          <div className="grid gap-2 sm:grid-cols-3">
            <label className="space-y-1">{L('Price a month (EGP)', 'السعر في الشهر (ج.م)')}<Input dir="ltr" inputMode="decimal" type="number" min={0} value={f.monthly} onChange={(e) => setF({ ...f, monthly: e.target.value })} /></label>
            <label className="space-y-1">{L('Discount for the whole level at once %', 'خصم الدفع للمستوى كله %')}<Input dir="ltr" inputMode="decimal" type="number" min={0} max={90} value={f.levelPct} onChange={(e) => setF({ ...f, levelPct: e.target.value })} placeholder={L('empty = not offered', 'فاضي = مش متاح')} /></label>
            <label className="space-y-1">{L('A free seat for every … children', 'مقعد مجاني لكل … طفل')}<Input dir="ltr" inputMode="numeric" type="number" min={2} value={f.freeEvery} onChange={(e) => setF({ ...f, freeEvery: e.target.value })} placeholder={L('empty = none', 'فاضي = مفيش')} /></label>
          </div>
          {monthly > 0 && f.levelPct !== '' && <p className="text-xs text-slate-600">{L(`Example: a 3-month level at once = ${levelPrice(monthly, 3, Number(f.levelPct))} EGP instead of ${monthly * 3}.`, `مثال: مستوى 3 شهور مرة واحدة = ${levelPrice(monthly, 3, Number(f.levelPct))} ج.م بدل ${monthly * 3}.`)}</p>}

          <section className="space-y-2">
            <h3 className="font-bold text-slate-900">{L('What the family gets', 'العيلة بتاخد إيه')}</h3>
            {features.map((x, i) => (
              <div key={x.key === 'FREE' ? x.id : x.key} className="space-y-2 rounded-xl border border-slate-200 p-2.5">
                <div className="flex items-start justify-between gap-2"><b className="text-slate-900">{x.key === 'FREE' && !x.textAr ? L('Your own feature', 'ميزة من عندك') : L(featureText(x).en, featureText(x).ar)}</b><button type="button" aria-label={L('Remove', 'شيل')} className="grid h-9 w-9 place-items-center rounded-lg text-rose-700 hover:bg-rose-50" onClick={() => setFeatures(features.filter((_, k) => k !== i))}><Trash2 className="h-4 w-4" /></button></div>
                <div className="flex flex-wrap items-end gap-2">
                  {'n' in x && <label className="w-24 space-y-1 text-xs text-slate-600">{L('How many', 'كام')}<Input dir="ltr" type="number" inputMode="numeric" min={1} disabled={x.n === null} value={x.n ?? ''} onChange={(e) => set(i, { n: Math.max(1, Number(e.target.value) || 1) } as Partial<Feature>)} /></label>}
                  {x.key === 'MAKEUP' && <label className="flex h-10 items-center gap-1.5 text-xs"><input type="checkbox" className="h-4 w-4" checked={x.n === null} onChange={(e) => set(i, { n: e.target.checked ? null : 1 } as Partial<Feature>)} />{L('no limit', 'من غير حد')}</label>}
                  {'per' in x && <label className="space-y-1 text-xs text-slate-600">{L('Every', 'كل')}<select className={box} value={x.per} onChange={(e) => set(i, { per: e.target.value } as Partial<Feature>)}>{(['MONTH', 'LEVEL'] as const).map((p) => <option key={p} value={p}>{L(PER_LABEL[p].en, PER_LABEL[p].ar)}</option>)}</select></label>}
                  {x.key === 'KIT_HOME' && <label className="flex h-10 items-center gap-1.5 text-xs"><input type="checkbox" className="h-4 w-4" checked={x.on} onChange={(e) => set(i, { on: e.target.checked } as Partial<Feature>)} />{L('goes home', 'يروّح البيت')}</label>}
                  {x.key === 'FREE' && <>
                    <label className="min-w-48 flex-1 space-y-1 text-xs text-slate-600">{L('In Arabic', 'اكتبها بالعربي')}<Input dir="rtl" value={x.textAr} maxLength={120} onChange={(e) => set(i, { textAr: e.target.value } as Partial<Feature>)} placeholder="هدية في آخر المستوى" /></label>
                    <label className="min-w-40 flex-1 space-y-1 text-xs text-slate-600">{L('In English', 'بالإنجليزي (اختياري)')}<Input dir="ltr" value={x.text} maxLength={120} onChange={(e) => set(i, { text: e.target.value } as Partial<Feature>)} /></label>
                    <label className="space-y-1 text-xs text-slate-600">{L('What the system does', 'السيستم يعمل إيه')}<select className={box} value={x.does} onChange={(e) => set(i, { does: e.target.value, ...(e.target.value === 'TEXT' ? { role: undefined } : { role: x.role ?? 'SECRETARY' }) } as Partial<Feature>)}><option value="TEXT">{L('Only words', 'كلام بس')}</option><option value="ONCE">{L('A task once', 'مهمة مرة واحدة')}</option><option value="MONTH">{L('A task every month', 'مهمة كل شهر')}</option><option value="LEVEL">{L('A task every level', 'مهمة كل مستوى')}</option></select></label>
                    {x.does !== 'TEXT' && <label className="space-y-1 text-xs text-slate-600">{L('Who does it', 'مين يعملها')}<select className={box} value={x.role} onChange={(e) => set(i, { role: e.target.value } as Partial<Feature>)}>{DUTY_ROLES.map((r) => <option key={r} value={r}>{L(DUTY_ROLE_LABEL[r].en, DUTY_ROLE_LABEL[r].ar)}</option>)}</select></label>}
                  </>}
                  {canCost && <label className="w-36 space-y-1 text-xs text-slate-600">{L('Costs us a month (EGP)', 'بيكلفنا في الشهر')}<Input dir="ltr" type="number" inputMode="decimal" min={0} value={x.cost ?? ''} onChange={(e) => set(i, { cost: n(e.target.value) } as Partial<Feature>)} placeholder="0" /></label>}
                </div>
              </div>
            ))}
            <div className="flex flex-wrap gap-2">
              {missing.map((r) => <Button key={r.key} type="button" size="sm" variant="outline" className="gap-1" title={r.hintAr} onClick={() => setFeatures([...features, r.start])}><Plus className="h-3.5 w-3.5" />{L(r.en, r.ar)}</Button>)}
              <Button type="button" size="sm" variant="outline" className="gap-1 border-dashed" onClick={() => setFeatures([...features, { key: 'FREE', id: Math.random().toString(36).slice(2, 10), text: '', textAr: '', does: 'TEXT' }])}><Plus className="h-3.5 w-3.5" />{L('Your own feature', 'ميزة من عندك')}</Button>
            </div>
          </section>
          <Button className="h-11 w-full" disabled={busy || f.name.trim().length < 2 || f.monthly === '' || (needsId && !f.scopeId)} onClick={save}>{busy ? L('Saving…', 'بيحفظ…') : L('Save', 'احفظ')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
