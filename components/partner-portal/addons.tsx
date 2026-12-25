'use client'
/**
 * S2426 (owner 24/12): «Extras» in the partner portal — a workshop, a competition, an extra session, a kit… with a ready price.
 * Ask → TechNova sends the price → the manager agrees (or says no) → done → one line on the next statement.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Sparkles } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ADDON_KIND_LABELS, ADDON_STATE_LABELS, ADDON_UNIT_LABELS, addonTotal, type Addon, type AddonKind, type AddonState, type AddonUnit } from '@/lib/partners/addons-rules'
import { PackagePick } from '@/components/family-packages/PackagePick'
import type { PackageOffer } from '@/lib/family-packages/engine'
import { bi, dayText, Empty, Failed, get, Loading, send } from './bits'

interface Order { id: string; campusId: string | null; key: string; kind: AddonKind; name: string; nameAr: string; unit: AddonUnit; quantity: number; price: number; total: number; wantedOn: string | null; note: string | null; answer: string | null; status: AddonState; doneOn: string | null; billed: boolean; at: string }
interface Data { familyPackages?: PackageOffer[]; catalog: Addon[]; orders: Order[]; places: { id: string; name: string }[]; canOrder: boolean; canAccept: boolean }

const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const TONE: Record<AddonState, 'good' | 'bad' | 'wait' | 'new' | 'off'> = { REQUESTED: 'wait', QUOTED: 'new', ACCEPTED: 'new', DONE: 'good', REFUSED: 'bad', DECLINED: 'off', CANCELLED: 'off' }

export function AddonsScreen({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pp-addons', as], queryFn: () => get<Data>('/api/partner-portal/addons', as) })
  const [pick, setPick] = useState<Addon | null>(null)
  const [form, setForm] = useState({ quantity: '1', wantedOn: '', campusId: '', note: '' })
  const fail = (e: unknown) => { const m = e instanceof Error ? e.message : ''; notify.error(m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m || L('Something went wrong', 'حصلت مشكلة')) }
  const refresh = () => qc.invalidateQueries({ queryKey: ['pp-addons', as] })
  const order = useMutation({
    mutationFn: () => send('/api/partner-portal/addons', as, 'POST', { action: 'order', key: pick?.key, quantity: Number(form.quantity), wantedOn: form.wantedOn || null, campusId: form.campusId || null, note: form.note }),
    onSuccess: () => { notify.success(L('Sent — we send you the price', 'اتبعت — هنبعتلكم السعر')); setPick(null); setForm({ quantity: '1', wantedOn: '', campusId: '', note: '' }); refresh() }, onError: fail,
  })
  const answer = useMutation({ mutationFn: (b: { id: string; action: string }) => send('/api/partner-portal/addons', as, 'POST', b), onSuccess: () => { notify.success(L('Done', 'تمام')); refresh() }, onError: fail })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  return (
    <div className="space-y-4" data-testid="pp-addons">
      {!!d.familyPackages?.length && <section className="space-y-2"><h2 className="text-lg font-bold text-slate-900">{L('Packages families choose from', 'الباقات اللي الأهالي بتختار منها')}</h2><PackagePick offers={d.familyPackages} /></section>}
      <section className="space-y-2">
        <h2 className="flex items-center gap-2 text-lg font-bold text-slate-900"><Sparkles className="h-5 w-5 text-amber-500" />{L('Add something for your children', 'ضيف حاجة لأطفالكم')}</h2>
        {!d.catalog.length ? <Empty>{L('Nothing is offered right now', 'مفيش إضافات متاحة دلوقتي')}</Empty> : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {d.catalog.map((a) => (
              <li key={a.key} className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="text-xs font-semibold text-slate-500">{bi(ADDON_KIND_LABELS[a.kind])}</p>
                <p className="font-bold text-slate-900">{L(a.name, a.nameAr)}</p>
                <p className="text-sm tabular-nums text-slate-700">{egp(a.price)} · {bi(ADDON_UNIT_LABELS[a.unit])}</p>
                {a.note && <p className="mt-1 text-xs text-slate-500">{a.note}</p>}
                {d.canOrder && <Button size="sm" className="mt-2 h-10 w-full" onClick={() => setPick(a)}>{L('Ask for it', 'اطلبها')}</Button>}
              </li>
            ))}
          </ul>
        )}
      </section>

      {pick && (
        <section className="space-y-2 rounded-2xl border border-blue-200 bg-blue-50 p-3" data-testid="pp-addon-form">
          <p className="font-bold text-slate-900">{L(pick.name, pick.nameAr)}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-600">{pick.unit === 'PER_CHILD' ? L('Children', 'عدد الأطفال') : pick.unit === 'PER_SESSION' ? L('Sessions', 'عدد الحصص') : L('How many', 'العدد')}<Input inputMode="numeric" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: e.target.value })} className="mt-1 h-11 bg-white" /></label>
            <label className="text-xs text-slate-600">{L('Wanted on (optional)', 'عايزينها يوم (اختياري)')}<Input type="date" value={form.wantedOn} onChange={(e) => setForm({ ...form, wantedOn: e.target.value })} className="mt-1 h-11 bg-white" /></label>
            {d.places.length > 1 && (
              <label className="col-span-2 text-xs text-slate-600">{L('Place', 'المكان')}
                <select value={form.campusId} onChange={(e) => setForm({ ...form, campusId: e.target.value })} className="mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-sm">
                  <option value="">{L('Any / all', 'أي مكان / كلهم')}</option>
                  {d.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </label>
            )}
            <label className="col-span-2 text-xs text-slate-600">{L('Anything we should know (optional)', 'حاجة نعرفها (اختياري)')}<Input value={form.note} maxLength={1000} onChange={(e) => setForm({ ...form, note: e.target.value })} className="mt-1 h-11 bg-white" /></label>
          </div>
          <p className="text-sm text-slate-700">{L('About', 'تقريبًا')} <b className="tabular-nums">{egp(addonTotal(pick.price, Number(form.quantity) || 1))}</b> — {L('we confirm the price before anything', 'هنأكد السعر قبل أي حاجة')}</p>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={order.isPending || !(Number(form.quantity) >= 1)} onClick={() => order.mutate()}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setPick(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}

      <section className="space-y-2">
        <h3 className="text-sm font-bold text-slate-900">{L('Your requests', 'طلباتكم')}</h3>
        {!d.orders.length ? <Empty>{L('No requests yet', 'لسه مفيش طلبات')}</Empty> : (
          <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {d.orders.map((o) => (
              <li key={o.id} className="space-y-1.5 px-3 py-2.5 text-sm" data-testid="pp-addon-order">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-slate-900">{L(o.name, o.nameAr)} ×{o.quantity}</span>
                  <StatusPill tone={TONE[o.status]}>{bi(ADDON_STATE_LABELS[o.status])}</StatusPill>
                </div>
                <p className="text-xs text-slate-500">{o.status === 'REQUESTED' ? L('Catalog price', 'سعر القايمة') : L('Price', 'السعر')}: <b className="tabular-nums text-slate-800">{egp(o.total)}</b>{o.wantedOn ? ` · ${dayText(o.wantedOn, locale)}` : ''}{o.billed ? ` · ${L('on a statement', 'في كشف الحساب')}` : ''}</p>
                {o.answer && <p className="rounded-xl bg-slate-50 p-2 text-xs text-slate-700"><b>TechNova: </b>{o.answer}</p>}
                <div className="flex flex-wrap gap-2">
                  {o.status === 'QUOTED' && d.canAccept && <><Button size="sm" className="h-9" disabled={answer.isPending} onClick={() => answer.mutate({ id: o.id, action: 'accept' })} data-testid="pp-addon-accept">{L('Agree', 'موافق')}</Button><Button size="sm" variant="outline" className="h-9" disabled={answer.isPending} onClick={() => answer.mutate({ id: o.id, action: 'decline' })}>{L('No, thanks', 'لا شكراً')}</Button></>}
                  {o.status === 'QUOTED' && !d.canAccept && <span className="text-xs text-amber-700">{L('The manager agrees to the price', 'المدير هو اللي يوافق على السعر')}</span>}
                  {(o.status === 'REQUESTED' || o.status === 'QUOTED') && d.canOrder && <Button size="sm" variant="ghost" className="h-9 text-rose-600" disabled={answer.isPending} onClick={() => answer.mutate({ id: o.id, action: 'cancel' })}>{L('Cancel the request', 'الغي الطلب')}</Button>}
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
