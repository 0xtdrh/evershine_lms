'use client'
/**
 * S2426 (owner 24/12): partner extras for TechNova staff.
 * `AddonCatalogCard` — the ready-price list (in «Partner settings»). `PartnerAddonOrders` — one partner's requests: send the price,
 * refuse, mark done (a done extra goes on the next statement by itself).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Sparkles, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { ADDON_KINDS, ADDON_KIND_LABELS, ADDON_STATE_LABELS, ADDON_UNITS, ADDON_UNIT_LABELS, type Addon, type AddonState } from '@/lib/partners/addons-rules'
import { PARTNER_KIND_LABELS } from '@/lib/partners/rules'

const bi = (o: { en: string; ar: string }) => L(o.en, o.ar)
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const err = (e: Error) => notify.error(e.message.includes(' · ') ? L(e.message.split(' · ')[0], e.message.split(' · ')[1]) : e.message)

export function AddonCatalogCard({ canEdit }: { canEdit: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['partner-addons-catalog'], queryFn: () => fetchApi<{ items: Addon[]; kinds: string[] }>('/api/partners/addons') })
  const [rows, setRows] = useState<Addon[] | null>(null)
  const list = rows ?? q.data?.items ?? []
  const set = (i: number, p: Partial<Addon>) => setRows(list.map((r, j) => (j === i ? { ...r, ...p } : r)))
  const save = useMutation({ mutationFn: () => fetchApi('/api/partners/addons', { method: 'PUT', body: JSON.stringify({ items: list }) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setRows(null); qc.invalidateQueries({ queryKey: ['partner-addons-catalog'] }) }, onError: err })
  const sel = 'h-9 rounded-md border border-slate-200 bg-white px-2 text-xs'
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3" data-testid="addon-catalog">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Sparkles className="h-4 w-4 text-amber-500" />{L('Extras partners can ask for (ready prices)', 'الإضافات اللي الشركاء يطلبوها (بأسعار جاهزة)')}</h3>
      <p className="text-xs text-slate-500">{L('Shown in the portal under «Extras». Leave the kinds empty = every kind of partner.', 'بتظهر في البوابة تحت «الإضافات». سيب الأنواع فاضية = كل أنواع الشركاء.')}</p>
      {list.map((a, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg bg-slate-50 p-2">
          <select className={sel} value={a.kind} disabled={!canEdit} onChange={(e) => set(i, { kind: e.target.value as Addon['kind'] })}>{ADDON_KINDS.map((k) => <option key={k} value={k}>{bi(ADDON_KIND_LABELS[k])}</option>)}</select>
          <Input className="h-9 w-40" placeholder={L('Name (Arabic)', 'الاسم بالعربي')} value={a.nameAr} disabled={!canEdit} onChange={(e) => set(i, { nameAr: e.target.value })} />
          <Input className="h-9 w-40" placeholder={L('Name (English)', 'الاسم بالإنجليزي')} value={a.name} disabled={!canEdit} onChange={(e) => set(i, { name: e.target.value })} />
          <Input type="number" min={0} className="h-9 w-24" value={a.price} disabled={!canEdit} onChange={(e) => set(i, { price: Number(e.target.value) })} />
          <select className={sel} value={a.unit} disabled={!canEdit} onChange={(e) => set(i, { unit: e.target.value as Addon['unit'] })}>{ADDON_UNITS.map((u) => <option key={u} value={u}>{bi(ADDON_UNIT_LABELS[u])}</option>)}</select>
          <select multiple className={`${sel} h-16`} value={a.partnerKinds} disabled={!canEdit} onChange={(e) => set(i, { partnerKinds: [...e.target.selectedOptions].map((o) => o.value) })} aria-label={L('Kinds of partner', 'أنواع الشركاء')}>
            {(q.data?.kinds ?? []).map((k) => <option key={k} value={k}>{PARTNER_KIND_LABELS[k as keyof typeof PARTNER_KIND_LABELS] ? bi(PARTNER_KIND_LABELS[k as keyof typeof PARTNER_KIND_LABELS]) : k}</option>)}
          </select>
          <label className="flex items-center gap-1 text-xs"><input type="checkbox" checked={a.active} disabled={!canEdit} onChange={(e) => set(i, { active: e.target.checked })} />{L('offered', 'متاحة')}</label>
          {canEdit && <button type="button" aria-label={L('Delete', 'امسح')} className="text-slate-400 hover:text-rose-600" onClick={() => setRows(list.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>}
        </div>
      ))}
      {canEdit && (
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="ghost" onClick={() => setRows([...list, { key: `A${Date.now().toString(36)}`, kind: 'WORKSHOP', name: '', nameAr: '', price: 0, unit: 'PER_CHILD', partnerKinds: [], active: true }])}><Plus className="me-1 h-4 w-4" />{L('Add an extra', 'ضيف إضافة')}</Button>
          {rows && <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>}
        </div>
      )}
    </section>
  )
}

interface Order { id: string; name: string; nameAr: string; kind: Addon['kind']; unit: Addon['unit']; quantity: number; price: number; total: number; wantedOn: string | null; note: string | null; answer: string | null; status: AddonState; doneOn: string | null; billed: boolean; at: string }

export function PartnerAddonOrders({ partnerId, canEdit }: { partnerId: string; canEdit: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['partner-addon-orders', partnerId], queryFn: () => fetchApi<Order[]>(`/api/partners/${partnerId}/addons`) })
  const [edit, setEdit] = useState<Record<string, { price: string; quantity: string; answer: string }>>({})
  const act = useMutation({
    mutationFn: (b: Record<string, unknown>) => fetchApi(`/api/partners/${partnerId}/addons`, { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['partner-addon-orders', partnerId] }) }, onError: err,
  })
  if (!q.data?.length) return null
  return (
    <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-3" data-testid="addon-orders">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><Sparkles className="h-4 w-4 text-amber-500" />{L('Extras the partner asked for', 'الإضافات اللي الشريك طلبها')}</h3>
      <ul className="divide-y divide-slate-100">
        {q.data.map((o) => {
          const e = edit[o.id] ?? { price: String(o.price), quantity: String(o.quantity), answer: o.answer ?? '' }
          const setE = (p: Partial<typeof e>) => setEdit({ ...edit, [o.id]: { ...e, ...p } })
          return (
            <li key={o.id} className="space-y-1.5 py-2 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{L(o.name, o.nameAr)} ×{o.quantity} · <span className="tabular-nums">{egp(o.total)}</span>{o.wantedOn ? ` · ${o.wantedOn}` : ''}</span>
                <StatusPill status={o.status}>{bi(ADDON_STATE_LABELS[o.status])}{o.billed ? ` · ${L('on a statement', 'في كشف')}` : ''}</StatusPill>
              </div>
              {o.note && <p className="text-xs text-slate-500">{o.note}</p>}
              {canEdit && (o.status === 'REQUESTED' || o.status === 'QUOTED') && (
                <div className="flex flex-wrap items-end gap-2 rounded-lg bg-slate-50 p-2">
                  <label className="text-xs">{L('Price', 'السعر')}<Input type="number" min={0} className="h-9 w-24" value={e.price} onChange={(x) => setE({ price: x.target.value })} /></label>
                  <label className="text-xs">{L('Number', 'العدد')}<Input type="number" min={1} className="h-9 w-20" value={e.quantity} onChange={(x) => setE({ quantity: x.target.value })} /></label>
                  <Input className="h-9 min-w-40 flex-1" placeholder={L('A word to the partner (optional)', 'كلمة للشريك (اختياري)')} value={e.answer} onChange={(x) => setE({ answer: x.target.value })} />
                  <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: 'quote', price: Number(e.price), quantity: Number(e.quantity), answer: e.answer })}>{o.status === 'QUOTED' ? L('Send the new price', 'ابعت السعر الجديد') : L('Send the price', 'ابعت السعر')}</Button>
                  <Button size="sm" variant="outline" className="text-rose-600" disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: 'refuse', answer: e.answer })}>{L('Not possible', 'مش متاح')}</Button>
                </div>
              )}
              {canEdit && o.status === 'ACCEPTED' && <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ id: o.id, action: 'done', doneOn: cairoToday() })}>{L('Done — put it on the next statement', 'اتعمل — نزّله في الكشف الجاي')}</Button>}
            </li>
          )
        })}
      </ul>
    </section>
  )
}
