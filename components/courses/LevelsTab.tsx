'use client'

/** Levels & prices: add, edit and delete a level, and its special price in each place. Same APIs and rights as before. */
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { campusLabel } from '@/lib/places/label'
import { Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import type { HubDetail, HubItem } from '@/lib/courses/hub-engine'
import type { HubLevel } from '@/lib/courses/hub-rules'
import { Field, field, Panel, soft } from './parts'
import { AR_NOUN, arCount, money, perText } from './text'
import { BringPanel } from './BringPanel'

function LevelDialog({ level, subjectId, levels, onClose }: { level: HubLevel | null; subjectId: string; levels: HubLevel[]; onClose: () => void }) {
  const qc = useQueryClient()
  const last = levels[levels.length - 1]
  const from = level ?? last
  const next = (last?.order ?? 0) + 1
  const [f, setF] = useState({
    name: level?.name ?? `Level ${next}`, order: String(level?.order ?? next), sessions: String(from?.sessions ?? 8), months: String(from?.months ?? 2),
    pricingType: from?.pricingType ?? 'MONTHLY', price: from?.price ? String(from.price) : '', isActive: level?.isActive ?? true,
  })
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value } as typeof f)
  const save = useMutation({
    mutationFn: () => {
      const price = Number(f.price)
      const body = { ...(level && { isActive: f.isActive }), name: f.name.trim(), order: Number(f.order), numberOfSessions: Number(f.sessions), numberOfMonths: Number(f.months), pricingType: f.pricingType, monthlyPrice: f.pricingType === 'MONTHLY' ? price : null, fullLevelPrice: f.pricingType === 'FULL_LEVEL' ? price : null }
      return level ? fetchApi(`/api/levels/${level.id}`, { method: 'PATCH', body: JSON.stringify(body) }) : fetchApi('/api/levels', { method: 'POST', body: JSON.stringify({ subjectId, ...body }) })
    },
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); ['courses-hub', 'levels', 'levels-all'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const ok = f.name.trim() && [f.order, f.sessions, f.months, f.price].every((v) => Number(v) > 0)
  const changed = level && (Number(f.sessions) !== level.sessions || Number(f.months) !== level.months)
  return (
    <Dialog open onOpenChange={(o) => { if (!o) onClose() }}>
      <DialogContent>
        <DialogHeader><DialogTitle>{level ? L('Edit level', 'تعديل المستوى') : L('New level', 'مستوى جديد')}</DialogTitle><DialogDescription>{L('New prices apply to new invoices only.', 'السعر الجديد على الفواتير الجاية بس.')}</DialogDescription></DialogHeader>
        <div className="space-y-3">
          <div className="grid grid-cols-[1fr_6rem] gap-3">
            <Field label={L('Level name', 'اسم المستوى')}><input className={field} maxLength={100} value={f.name} onChange={set('name')} /></Field>
            <Field label={L('Order', 'الترتيب')}><input type="number" min={1} className={field} value={f.order} onChange={set('order')} /></Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label={L('Sessions in the level', 'حصص المستوى كله')}><input type="number" min={1} className={field} value={f.sessions} onChange={set('sessions')} /></Field>
            <Field label={L('Months', 'الشهور')}><input type="number" min={1} className={field} value={f.months} onChange={set('months')} /></Field>
            <Field label={L('Paid', 'الدفع')}><select className={field} value={f.pricingType} onChange={set('pricingType')}><option value="MONTHLY">{L('Every month', 'كل شهر')}</option><option value="FULL_LEVEL">{L('The whole level', 'المستوى كله')}</option></select></Field>
            <Field label={L('Price (EGP)', 'السعر (ج.م)')}><input type="number" min={1} className={field} value={f.price} onChange={set('price')} /></Field>
          </div>
          {level && <label className="flex min-h-11 items-center gap-2 text-sm text-slate-700"><input type="checkbox" className="h-5 w-5" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} />{L('Open for new groups and bookings', 'مفتوح لجروبات وحجوزات جديدة')}</label>}
          {!!changed && level.groups > 0 && <p className="rounded-lg bg-amber-50 p-2 text-xs font-semibold text-amber-900">{L(`${level.groups} running group(s) use this level: their number of sessions and end date change too.`, `${arCount(level.groups, AR_NOUN.group)} شغالة على المستوى ده: عدد حصصها وميعاد نهايتها هيتغيروا معاه.`)}</p>}
        </div>
        <DialogFooter><Button className="min-h-11" disabled={!ok || save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function PlacePricesPanel({ item, places }: { item: HubItem; places: HubDetail['places'] }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const levels = item.levels.filter((l) => l.isActive)
  const [placeId, setPlaceId] = useState(places[0]?.id ?? '')
  const place = places.find((p) => p.id === placeId)
  const [draft, setDraft] = useState<Record<string, string>>({})
  const canEdit = !!place && can(place.kind === 'PARTNER' ? 'partners' : 'campuses', 'update')
  const value = (id: string) => draft[id] ?? (place?.prices[id] != null ? String(place.prices[id]) : '')
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/places/${placeId}/prices`, { method: 'PUT', body: JSON.stringify({ items: Object.entries(draft).map(([levelId, v]) => {
      const price = v.trim() === '' ? null : Number(v)
      const monthly = levels.find((l) => l.id === levelId)?.pricingType === 'MONTHLY'
      return { levelId, monthlyPrice: monthly ? price : null, fullLevelPrice: monthly ? null : price }
    }) }) }),
    onSuccess: () => { notify.success(L('Saved — new invoices use it', 'اتحفظ — الفواتير الجديدة هتمشي عليه')); setDraft({}); ['courses-hub-detail', 'place-prices'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!places.length || !levels.length) return null
  return (
    <Panel title={L('A special price in one place', 'سعر خاص في مكان معيّن')} testId="hub-place-prices">
      <p className="mb-3 text-sm text-slate-500">{L('Leave a box empty and the normal price applies.', 'سيب الخانة فاضية والسعر العادي هو اللي هيمشي.')}</p>
      <select aria-label={L('Place', 'المكان')} className={`${field} sm:max-w-xs`} value={placeId} onChange={(e) => { setPlaceId(e.target.value); setDraft({}) }}>
        {places.map((p) => { const c = levels.filter((l) => p.prices[l.id] != null).length; return <option key={p.id} value={p.id}>{campusLabel(p)}{c ? ` · ${L('special price', 'ليه سعر خاص')}` : ''}</option> })}
      </select>
      <div className="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
        {levels.map((l) => (
          <label key={l.id} className="flex items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm">
            <span><b className="block text-slate-800">{item.courses.length > 1 ? `${l.course} · ${l.name}` : l.name}</b><span className="text-xs text-slate-500">{L('Normal', 'العادي')} {l.price ? money(l.price) : '—'}</span></span>
            <input type="number" min={0} disabled={!canEdit} aria-label={`${l.course} ${l.name}`} placeholder={l.price ? String(l.price) : ''} className="h-11 w-24 rounded-lg border border-slate-200 bg-white px-2" value={value(l.id)} onChange={(e) => setDraft({ ...draft, [l.id]: e.target.value })} />
          </label>
        ))}
      </div>
      {canEdit && Object.keys(draft).length > 0 && <Button className="mt-3 min-h-11" disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save prices', 'احفظ الأسعار')}</Button>}
    </Panel>
  )
}

export function LevelsTab({ item, detail }: { item: HubItem; detail?: HubDetail }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [edit, setEdit] = useState<{ level: HubLevel | null; subjectId: string } | null>(null)
  const remove = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/levels/${id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Level deleted', 'المستوى اتمسح')); ['courses-hub', 'levels', 'levels-all'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-4">
      {item.courses.map((c) => {
        const levels = item.levels.filter((l) => l.subjectId === c.id)
        return (
          <Panel key={c.id} testId="hub-levels" title={item.courses.length > 1 ? c.name : L('Levels', 'المستويات')} action={can('class_sections', 'create') && <button type="button" className={soft} onClick={() => setEdit({ level: null, subjectId: c.id })}><Plus className="h-4 w-4" />{L('Level', 'مستوى')}</button>}>
            {!levels.length && <p className="py-4 text-sm text-slate-500">{L('No levels yet. Add the first one.', 'لسه مفيش مستويات. ضيف أول واحد.')}</p>}
            <ul className="divide-y divide-slate-100">
              {levels.map((l) => (
                <li key={l.id} className={`flex items-center justify-between gap-2 py-2.5 ${l.isActive ? '' : 'opacity-60'}`}>
                  <div className="min-w-0 text-sm">
                    <p className="font-bold text-slate-900">{l.name}{!l.isActive && <span className="ms-2 text-xs font-normal text-slate-500">{L('stopped', 'موقوف')}</span>}</p>
                    <p className="text-slate-500">{L(`${l.sessions} sessions in ${l.months} month(s)`, `${arCount(l.sessions, AR_NOUN.session)} في ${arCount(l.months, AR_NOUN.month)}`)}{l.groups > 0 && ` · ${L(`${l.groups} group(s)`, arCount(l.groups, AR_NOUN.group))}`}</p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className={`text-end text-sm font-semibold ${l.price ? 'text-slate-800' : 'text-amber-700'}`}>{l.price ? <>{money(l.price)} <span className="block text-xs font-normal text-slate-500">{perText(l.pricingType)}</span></> : L('no price', 'من غير سعر')}</span>
                    {can('class_sections', 'update') && <button type="button" aria-label={L(`Edit ${l.name}`, `عدّل ${l.name}`)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-slate-600 hover:bg-slate-100" onClick={() => setEdit({ level: l, subjectId: c.id })}><Pencil className="h-4 w-4" /></button>}
                    {can('class_sections', 'delete') && l.groups === 0 && <button type="button" disabled={remove.isPending} aria-label={L(`Delete ${l.name}`, `امسح ${l.name}`)} className="inline-flex h-11 w-11 items-center justify-center rounded-lg text-rose-600 hover:bg-rose-50" onClick={async () => { if (await ask(L(`Delete ${l.name} of ${c.name}? This cannot be undone.`, `تمسح ${l.name} من ${c.name}؟ مش هتقدر ترجّعه.`))) remove.mutate(l.id) }}><Trash2 className="h-4 w-4" /></button>}
                  </div>
                </li>
              ))}
            </ul>
          </Panel>
        )
      })}
      {detail && <PlacePricesPanel key={item.id} item={item} places={detail.places} />}
      <BringPanel key={`bring-${item.id}`} item={item} />
      {edit && <LevelDialog level={edit.level} subjectId={edit.subjectId} levels={item.levels.filter((l) => l.subjectId === edit.subjectId)} onClose={() => setEdit(null)} />}
    </div>
  )
}
