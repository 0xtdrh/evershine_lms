'use client'

/**
 * Packages batch (S580): the catalog of pieces we sell to partner bodies (programmes, add-ons, services) with the price,
 * the lowest price and OUR cost, the discount rules of packages, the ready packages, and the report «which package sells
 * most and what it earns». APIs /api/packages/*. Cost / lowest price need partner_finance:read.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchApi } from '@/lib/api-client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { ITEM_KINDS, ITEM_KIND_LABELS, UNITS, UNIT_LABELS, type DiscountRules, type ItemKind, type Unit } from '@/lib/packages/rules'

interface Item { id: string; kind: ItemKind; name: string; nameAr: string | null; unit: Unit; price: number; minPrice: number | null; cost: number | null; sessions: number | null; isActive: boolean }
interface Template { id: string; name: string; nameAr: string | null; hintAr: string | null; lines: { itemId: string; qty: number; periods: number }[] }
interface Report { rows: { key: string; name: string; nameAr: string | null; sold: number; partners: number; total: number; avgTotal: number; profit: number; avgProfit: number; marginPct: number | null }[]; states: Record<string, number> }
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const TABS = ['catalog', 'ready', 'rules', 'report'] as const

export function PackagesCentre() {
  const { locale } = useI18n()
  const { can, ready } = useMyPermissions()
  const [urlTab, setTab] = useUrlTab()
  const tab = (TABS as readonly string[]).includes(urlTab ?? '') ? (urlTab as (typeof TABS)[number]) : 'catalog'
  const canEdit = can('partners', 'update') && can('partner_finance', 'read')
  const canMoney = can('partner_finance', 'read')
  const nm = (l: { name: string; nameAr: string | null }) => (locale === 'ar' && l.nameAr ? l.nameAr : l.name)
  if (!ready) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
  const names: Record<(typeof TABS)[number], string> = { catalog: L('Catalog', 'الكتالوج'), ready: L('Ready packages', 'الباقات الجاهزة'), rules: L('Discount rules', 'قواعد الخصم'), report: L('What sells', 'إيه اللي بيتباع') }
  return (
    <div className="space-y-4">
      <div role="tablist" className="flex flex-wrap gap-1.5">
        {TABS.filter((t) => t !== 'report' || canMoney).map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} type="button" onClick={() => setTab(t)} className={`min-h-10 rounded-full px-3.5 text-sm font-semibold ${tab === t ? 'bg-indigo-600 text-white' : 'border border-slate-300 bg-white text-slate-700'}`}>{names[t]}</button>
        ))}
      </div>
      {tab === 'catalog' && <Catalog canEdit={canEdit} canMoney={canMoney} nm={nm} />}
      {tab === 'ready' && <Ready nm={nm} />}
      {tab === 'rules' && <Rules canEdit={can('partner_finance', 'approve')} />}
      {tab === 'report' && canMoney && <ReportTab nm={nm} />}
    </div>
  )
}

type Nm = (l: { name: string; nameAr: string | null }) => string
const blankItem = { kind: 'PROGRAMME' as ItemKind, name: '', nameAr: '', unit: 'PER_STUDENT_MONTH' as Unit, price: '', minPrice: '', cost: '', sessions: '' }

function Catalog({ canEdit, canMoney, nm }: { canEdit: boolean; canMoney: boolean; nm: Nm }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['packages-catalog', 'all'], queryFn: () => fetchApi<Item[]>('/api/packages/catalog?all=1') })
  const [edit, setEdit] = useState<{ id: string | null; f: typeof blankItem } | null>(null)
  const save = useMutation({
    mutationFn: (v: { id: string | null; body: Record<string, unknown> }) => fetchApi(v.id ? `/api/packages/catalog/${v.id}` : '/api/packages/catalog', { method: v.id ? 'PATCH' : 'POST', body: JSON.stringify(v.body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setEdit(null); void qc.invalidateQueries({ queryKey: ['packages-catalog'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  const rows = data ?? []
  const noPrice = rows.filter((r) => r.isActive && r.price === 0).length
  const open = (i: Item) => setEdit({ id: i.id, f: { kind: i.kind, name: i.name, nameAr: i.nameAr ?? '', unit: i.unit, price: String(i.price), minPrice: String(i.minPrice ?? 0), cost: String(i.cost ?? 0), sessions: i.sessions == null ? '' : String(i.sessions) } })
  const f = edit?.f
  const set = (patch: Partial<typeof blankItem>) => setEdit((e) => e && { ...e, f: { ...e.f, ...patch } })
  return (
    <div className="space-y-3">
      {noPrice > 0 && <p className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{L(`${noPrice} piece(s) have no price yet. Write the price, the lowest price and our cost once — packages use them.`, `${arCount(noPrice, AR_NOUN.piece)} لسه من غير سعر. اكتب السعر وأقل سعر والتكلفة علينا مرة واحدة — الباقات بتاخد منهم.`)}</p>}
      {canEdit && !edit && <Button size="sm" onClick={() => setEdit({ id: null, f: blankItem })}><Plus className="me-1 h-4 w-4" />{L('Add a piece', 'ضيف قطعة')}</Button>}
      {edit && f && (
        <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-3">
          <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Name (English)', 'الاسم (إنجليزي)')}</span><Input className="h-10 bg-white" value={f.name} onChange={(e) => set({ name: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Name (Arabic)', 'الاسم (عربي)')}</span><Input className="h-10 bg-white" value={f.nameAr} onChange={(e) => set({ nameAr: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Kind', 'النوع')}</span><select className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={f.kind} onChange={(e) => set({ kind: e.target.value as ItemKind })}>{ITEM_KINDS.map((k) => <option key={k} value={k}>{L(ITEM_KIND_LABELS[k].en, ITEM_KIND_LABELS[k].ar)}</option>)}</select></label>
            <label className="space-y-1 text-xs text-slate-600"><span className="block">{L('Priced', 'بتتسعّر')}</span><select className="h-10 w-full rounded-md border border-slate-300 bg-white px-2 text-sm" value={f.unit} onChange={(e) => set({ unit: e.target.value as Unit })}>{UNITS.map((u) => <option key={u} value={u}>{L(UNIT_LABELS[u].en, UNIT_LABELS[u].ar)}</option>)}</select></label>
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Price', 'السعر')}</span><Input type="number" min={0} className="h-10 bg-white" value={f.price} onChange={(e) => set({ price: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Lowest price', 'أقل سعر')}</span><Input type="number" min={0} className="h-10 bg-white" value={f.minPrice} onChange={(e) => set({ minPrice: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Our cost', 'التكلفة علينا')}</span><Input type="number" min={0} className="h-10 bg-white" value={f.cost} onChange={(e) => set({ cost: e.target.value })} /></label>
            <label className="space-y-1 text-xs text-slate-600"><span>{L('Sessions by our instructors (per unit)', 'حصص على مدربينا (للوحدة)')}</span><Input type="number" min={0} className="h-10 bg-white" value={f.sessions} onChange={(e) => set({ sessions: e.target.value })} /></label>
          </div>
          <div className="flex justify-end gap-2">
            <Button size="sm" variant="outline" onClick={() => setEdit(null)}>{L('Cancel', 'إلغاء')}</Button>
            <Button size="sm" disabled={save.isPending || f.name.trim().length < 2} onClick={() => save.mutate({ id: edit.id, body: { ...f, price: Number(f.price) || 0, minPrice: Number(f.minPrice) || 0, cost: Number(f.cost) || 0, sessions: f.sessions === '' ? null : Number(f.sessions) } })}>{L('Save', 'احفظ')}</Button>
          </div>
        </div>
      )}
      {ITEM_KINDS.map((k) => {
        const list = rows.filter((r) => r.kind === k)
        if (!list.length) return null
        return (
          <section key={k}>
            <h3 className="mb-1.5 text-sm font-bold text-slate-900">{L(`${ITEM_KIND_LABELS[k].en}s`, k === 'PROGRAMME' ? 'البرامج' : k === 'ADDON' ? 'الإضافات' : 'الخدمات')} ({list.length})</h3>
            <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
              {list.map((i) => (
                <li key={i.id} className={`rounded-xl border p-3 ${i.isActive ? 'border-slate-200 bg-white' : 'border-slate-200 bg-slate-50 opacity-70'}`}>
                  <p className="font-semibold text-slate-900">{nm(i)}</p>
                  <p className="text-xs text-slate-500">{L(UNIT_LABELS[i.unit].en, UNIT_LABELS[i.unit].ar)}{i.sessions ? ` · ${L(`${i.sessions} session(s)`, arCount(i.sessions, AR_NOUN.session))}` : ''}</p>
                  <p className="mt-1 text-sm"><b className={`tabular-nums ${i.price === 0 ? 'text-amber-700' : 'text-slate-900'}`}>{i.price === 0 ? L('no price yet', 'لسه من غير سعر') : egp(i.price)}</b>{canMoney && i.price > 0 && <span className="text-xs text-slate-500"> · {L('lowest', 'أقل')} {egp(i.minPrice ?? 0)} · {L('cost', 'تكلفة')} {egp(i.cost ?? 0)}</span>}</p>
                  {canEdit && (
                    <div className="mt-2 flex gap-1.5">
                      <Button size="sm" variant="outline" className="h-8" onClick={() => open(i)}>{L('Edit', 'عدّل')}</Button>
                      <Button size="sm" variant="outline" className="h-8" disabled={save.isPending} onClick={() => save.mutate({ id: i.id, body: { ...i, isActive: !i.isActive } })}>{i.isActive ? L('Switch off', 'وقّفها') : L('Switch on', 'شغّلها')}</Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          </section>
        )
      })}
    </div>
  )
}

function Ready({ nm }: { nm: Nm }) {
  const t = useQuery({ queryKey: ['packages-templates'], queryFn: () => fetchApi<Template[]>('/api/packages/templates') })
  const c = useQuery({ queryKey: ['packages-catalog', 'all'], queryFn: () => fetchApi<Item[]>('/api/packages/catalog?all=1') })
  if (t.isLoading) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600">{L('A ready package fills the builder in one tap (on the partner page → Packages). You can change anything after.', 'الباقة الجاهزة بتملى شاشة البناء بضغطة (في صفحة الشريك ← الباقات). تقدر تغيّر أي حاجة بعدها.')}</p>
      <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {(t.data ?? []).map((x) => (
          <li key={x.id} className="rounded-xl border border-slate-200 bg-white p-3">
            <p className="font-semibold text-slate-900">{nm(x)}</p>
            <p className="text-xs text-slate-500">{x.hintAr}</p>
            <ul className="mt-1.5 list-inside list-disc text-xs text-slate-700">{x.lines.map((l, i) => { const it = c.data?.find((y) => y.id === l.itemId); return it ? <li key={i}>{nm(it)}{l.qty > 1 ? ` × ${l.qty}` : ''}</li> : null })}</ul>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Rules({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['packages-rules'], queryFn: () => fetchApi<DiscountRules>('/api/packages/rules') })
  const [f, setF] = useState<DiscountRules | null>(null)
  const v = f ?? data
  const save = useMutation({
    mutationFn: (body: DiscountRules) => fetchApi<DiscountRules>('/api/packages/rules', { method: 'PUT', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setF(null); void qc.invalidateQueries({ queryKey: ['packages-rules'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!v) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  const n = (s: string) => Math.max(0, Math.min(90, Number(s) || 0))
  return (
    <div className="max-w-xl space-y-3">
      <p className="text-sm text-slate-600">{L('Discounts a package gets by itself. They apply one after the other, and never push a package below the lowest price without the manager.', 'خصومات الباقة بتاخدها لوحدها. بتتطبق واحد ورا التاني، ومابتنزّلش الباقة تحت أقل سعر من غير المدير.')}</p>
      <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3">
        <p className="text-sm font-bold text-slate-900">{L('Package discount (by the number of pieces)', 'خصم الباقة (حسب عدد القطع)')}</p>
        {v.bundle.map((b, i) => (
          <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
            <span>{L('From', 'من')}</span><Input type="number" min={2} disabled={!canEdit} aria-label={L('pieces', 'قطع')} className="h-9 w-20" value={b.from} onChange={(e) => setF({ ...v, bundle: v.bundle.map((x, j) => (j === i ? { ...x, from: Math.max(2, Math.round(Number(e.target.value) || 2)) } : x)) })} />
            <span>{L('pieces →', 'قطع ←')}</span><Input type="number" min={0} disabled={!canEdit} aria-label="%" className="h-9 w-20" value={b.pct} onChange={(e) => setF({ ...v, bundle: v.bundle.map((x, j) => (j === i ? { ...x, pct: n(e.target.value) } : x)) })} /><span>%</span>
            {canEdit && <button type="button" className="text-xs text-rose-700" onClick={() => setF({ ...v, bundle: v.bundle.filter((_, j) => j !== i) })}>{L('remove', 'شيل')}</button>}
          </div>
        ))}
        {canEdit && v.bundle.length < 6 && <Button size="sm" variant="outline" className="h-8" onClick={() => setF({ ...v, bundle: [...v.bundle, { from: (v.bundle.at(-1)?.from ?? 1) + 2, pct: 5 }] })}><Plus className="me-1 h-3.5 w-3.5" />{L('Step', 'درجة')}</Button>}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 text-sm"><span className="block font-bold text-slate-900">{L('Full year %', 'سنة كاملة %')}</span><Input type="number" min={0} disabled={!canEdit} className="h-10" value={v.fullYearPct} onChange={(e) => setF({ ...v, fullYearPct: n(e.target.value) })} /></label>
        <label className="space-y-1 rounded-xl border border-slate-200 bg-white p-3 text-sm"><span className="block font-bold text-slate-900">{L('Early signing %', 'توقيع مبكر %')}</span><Input type="number" min={0} disabled={!canEdit} className="h-10" value={v.earlyPct} onChange={(e) => setF({ ...v, earlyPct: n(e.target.value) })} /></label>
      </div>
      {canEdit ? <Button size="sm" disabled={!f || save.isPending} onClick={() => f && save.mutate(f)}>{L('Save the rules', 'احفظ القواعد')}</Button> : <p className="text-xs text-slate-500">{L('Only who approves partner money changes these.', 'اللي بيعتمد فلوس الشركاء بس هو اللي يغيّر دول.')}</p>}
    </div>
  )
}

function ReportTab({ nm }: { nm: Nm }) {
  const { data, isLoading } = useQuery({ queryKey: ['packages-report'], queryFn: () => fetchApi<Report>('/api/packages/report') })
  if (isLoading || !data) return <div className="flex justify-center py-8"><Loader2 className="h-5 w-5 animate-spin text-slate-400" /></div>
  const s = data.states
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {([['ACCEPTED', L('Live', 'شغالة')], ['SENT', L('Sent, waiting', 'مبعوتة ومستنية')], ['DRAFT', L('Drafts', 'مسودات')], ['DECLINED', L('Declined', 'اترفضت')]] as const).map(([k, label]) => (
          <div key={k} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{label}</p><p className="text-xl font-bold tabular-nums text-slate-900">{s[k] ?? 0}</p></div>
        ))}
      </div>
      {data.rows.length === 0 ? <p className="rounded-xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('No package was accepted yet.', 'لسه مفيش باقة اتوافق عليها.')}</p> : (
        <ul className="space-y-2">
          {data.rows.map((r) => (
            <li key={r.key} className="rounded-xl border border-slate-200 bg-white p-3">
              <div className="flex flex-wrap items-center justify-between gap-2"><p className="font-semibold text-slate-900">{nm(r)}</p><p className="text-sm text-slate-600">{r.sold} {L('sold', 'اتباعت')} · {r.partners} {L('partner(s)', 'جهة')}</p></div>
              <p className="mt-1 text-sm text-slate-700">{L('Income', 'الدخل')}: <b className="tabular-nums">{egp(r.total)}</b> · {L('profit', 'الربح')}: <b className="tabular-nums text-emerald-700">{egp(r.profit)}</b>{r.marginPct != null && ` (${r.marginPct}%)`} · {L('average', 'المتوسط')}: {egp(r.avgTotal)}</p>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
