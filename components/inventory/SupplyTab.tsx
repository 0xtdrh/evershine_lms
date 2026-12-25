'use client'
/** 2-ج (S2767) «order again»: what went under its minimum → a card with the quantity, the cheapest and the last supplier and a ready message; then what is on its way; then the suppliers. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { orderText } from '@/lib/inventory/rules'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ArriveDialog } from './ArriveDialog'
import { selectCls, when, type Place } from './shared'
import { Loader2, MessageCircle, PackageCheck, Plus, ShoppingCart, Truck } from 'lucide-react'

interface Sup { id: string; name: string; phone: string | null; note: string | null; isActive: boolean }
interface Pick { id: string; name: string; phone: string | null; price: number }
interface Low { itemId: string; campusId: string; campusName: string; itemAr: string; itemEn: string; have: number; min: number; onWay: number; ask: number; cheapest: Pick | null; last: Pick | null }
interface Order { id: string; itemAr: string; itemEn: string; campusName: string; supplier: string; phone: string | null; qty: number; unitPrice: number | null; status: string; arrivedQty: number | null; paid: number | null; note: string | null; by: string; createdAt: string; closedAt: string | null; text: string }
interface Board { low: Low[]; open: Order[]; done: Order[]; suppliers: Sup[] }

const egp = (n: number) => L(`${n} EGP`, `${n} ج.م`)
const wa = (phone: string | null, text: string) => `https://wa.me/${phone ? phone.replace(/\D/g, '').replace(/^0(?=1\d{9}$)/, '20') : ''}?text=${encodeURIComponent(text)}`

export function SupplyTab({ places, items }: { places: Place[]; items: { id: string; nameAr: string; nameEn: string }[] }) {
  const qc = useQueryClient()
  const board = useQuery({ queryKey: ['inventory', 'supply'], queryFn: () => fetchApi<Board>('/api/inventory/supply') })
  const [ask, setAsk] = useState<Partial<Low> | null>(null)
  const [arrive, setArrive] = useState<Order | null>(null)
  const [stop, setStop] = useState<Order | null>(null)
  const [sup, setSup] = useState<Partial<Sup> | null>(null)
  const op = useMutation({
    mutationFn: (b: object) => fetchApi('/api/inventory/supply', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setSup(null); setStop(null); qc.invalidateQueries({ queryKey: ['inventory'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (board.error) return <ListEmpty title={(board.error as Error).message} failed onRetry={() => board.refetch()} />
  if (!board.data) return <Loader2 className="mx-auto h-6 w-6 animate-spin text-slate-400" />
  const b = board.data, todo = b.low.filter((l) => l.ask > 0)
  return (
    <div className="space-y-6">
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{L('Order now', 'اطلب دلوقتي')}</h3><Button size="sm" variant="outline" onClick={() => setAsk({})}><Plus className="me-1 h-4 w-4" />{L('Order something else', 'اطلب حاجة تانية')}</Button></div>
        {!todo.length ? <ListEmpty icon={PackageCheck} title={L('Nothing is under its minimum', 'مفيش حاجة تحت الحد')} hint={L('Write a minimum on the item: under it, it shows here by itself.', 'اكتب حد أدنى للصنف: لما ينزل عنه هيظهر هنا لوحده.')} /> : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">{todo.map((r) => (
            <li key={`${r.itemId}${r.campusId}`} className="space-y-2 rounded-lg border border-slate-200 bg-white p-3 text-sm">
              <div className="flex items-start justify-between gap-2"><p className="font-semibold">{L(r.itemEn || r.itemAr, r.itemAr)}<span className="block text-xs font-normal text-slate-500">{r.campusName}</span></p><StatusPill tone={r.have ? 'wait' : 'bad'}>{L(`${r.have} of ${r.min}`, `${r.have} من ${r.min}`)}</StatusPill></div>
              <p className="text-xs text-slate-600">{r.cheapest ? L(`Cheapest: ${r.cheapest.name}, ${r.cheapest.price} EGP`, `الأرخص: ${r.cheapest.name}، ${r.cheapest.price} ج.م`) : L('No price written yet', 'لسه مفيش سعر مكتوب')}{r.last && r.last.id !== r.cheapest?.id && ` · ${L(`last time: ${r.last.name}, ${r.last.price} EGP`, `آخر مرة: ${r.last.name}، ${r.last.price} ج.م`)}`}</p>
              {r.onWay > 0 && <p className="text-xs text-slate-600">{L(`${r.onWay} on the way`, `${r.onWay} في الطريق`)}</p>}
              <Button size="sm" className="w-full" onClick={() => setAsk(r)}><ShoppingCart className="me-1 h-4 w-4" />{L(`Order ${r.ask}`, `اطلب ${r.ask}`)}</Button>
            </li>
          ))}</ul>
        )}
      </section>
      {b.open.length > 0 && (
        <section className="space-y-2">
          <h3 className="font-semibold">{L('On the way', 'في الطريق')}</h3>
          <ul className="divide-y rounded-lg border border-slate-200">{b.open.map((o) => (
            <li key={o.id} className="flex flex-wrap items-center justify-between gap-2 p-3 text-sm">
              <span className="min-w-0"><b>{L(o.itemEn || o.itemAr, o.itemAr)} × {o.qty}</b><span className="block text-xs text-slate-500">{[o.supplier, o.campusName, o.unitPrice !== null && L(`${o.unitPrice} EGP each`, `الواحد بـ ${o.unitPrice} ج.م`), `${o.by}، ${when(o.createdAt)}`].filter(Boolean).join(' · ')}</span></span>
              <span className="flex flex-wrap gap-1.5">
                <a href={wa(o.phone, o.text)} target="_blank" rel="noreferrer" className="inline-flex min-h-9 items-center gap-1 rounded-md border border-slate-300 px-2 text-xs font-semibold"><MessageCircle className="h-4 w-4" />{L('Message', 'رسالة')}</a>
                <Button size="sm" onClick={() => setArrive(o)}><Truck className="me-1 h-4 w-4" />{L('Arrived', 'وصل')}</Button>
                <Button size="sm" variant="ghost" onClick={() => setStop(o)}>{L('Cancel it', 'الغيه')}</Button>
              </span>
            </li>
          ))}</ul>
        </section>
      )}
      <section className="space-y-2">
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold">{L('Suppliers', 'الموردين')}</h3><Button size="sm" variant="outline" onClick={() => setSup({ name: '', phone: '', note: '', isActive: true })}><Plus className="me-1 h-4 w-4" />{L('Supplier', 'مورد')}</Button></div>
        {!b.suppliers.length ? <p className="text-sm text-slate-500">{L('Add the shops you buy from: the prices are kept for each.', 'ضيف المحلات اللي بتشتري منها: سعر كل واحد بيتحفظ.')}</p> : (
          <ul className="divide-y rounded-lg border border-slate-200">{b.suppliers.map((s) => (
            <li key={s.id} className={`flex items-center justify-between gap-2 p-3 text-sm ${s.isActive ? '' : 'opacity-50'}`}><span><b>{s.name}</b><span className="block text-xs text-slate-500" dir="auto">{[s.phone, s.note].filter(Boolean).join(' · ')}</span></span><Button size="sm" variant="outline" onClick={() => setSup(s)}>{L('Edit', 'تعديل')}</Button></li>
          ))}</ul>
        )}
      </section>
      {b.done.length > 0 && (
        <details className="rounded-lg border border-slate-200 p-3 text-sm"><summary className="cursor-pointer font-semibold">{L('Last orders', 'آخر الطلبات')}</summary>
          <ul className="mt-2 divide-y">{b.done.map((o) => <li key={o.id} className="flex flex-wrap justify-between gap-2 py-2"><span>{L(o.itemEn || o.itemAr, o.itemAr)} × {o.arrivedQty ?? o.qty}{o.supplier && ` · ${o.supplier}`}{o.status === 'CANCELLED' && o.note && ` · ${o.note}`}</span><span className="flex items-center gap-2">{o.paid ? egp(o.paid) : ''}<StatusPill tone={o.status === 'ARRIVED' ? 'good' : 'off'}>{o.status === 'ARRIVED' ? L('Arrived', 'وصل') : L('Cancelled', 'اتلغى')}</StatusPill></span></li>)}</ul>
        </details>
      )}
      {ask && <OrderDialog row={ask} places={places} items={items} suppliers={b.suppliers.filter((s) => s.isActive)} onClose={() => setAsk(null)} />}
      {arrive && <ArriveDialog id={arrive.id} name={L(arrive.itemEn || arrive.itemAr, arrive.itemAr)} qty={arrive.qty} unitPrice={arrive.unitPrice} onClose={() => setArrive(null)} />}
      {stop && <StopDialog busy={op.isPending} onClose={() => setStop(null)} onSave={(note) => op.mutate({ op: 'cancel', id: stop.id, note })} />}
      {sup && (
        <Dialog open onOpenChange={(o) => !o && setSup(null)}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>{sup.id ? L('Edit the supplier', 'تعديل المورد') : L('A new supplier', 'مورد جديد')}</DialogTitle></DialogHeader>
          <div className="space-y-2 text-sm">
            <label className="block">{L('Name', 'الاسم')}<Input value={sup.name ?? ''} onChange={(e) => setSup({ ...sup, name: e.target.value })} /></label>
            <label className="block">{L('Mobile (WhatsApp)', 'الموبايل (واتساب)')}<Input dir="ltr" inputMode="tel" value={sup.phone ?? ''} onChange={(e) => setSup({ ...sup, phone: e.target.value })} /></label>
            <label className="block">{L('Note', 'ملاحظة')}<Input value={sup.note ?? ''} onChange={(e) => setSup({ ...sup, note: e.target.value })} placeholder={L('e.g. delivers on Thursdays', 'مثلًا بيوصّل يوم الخميس')} /></label>
            {sup.id && <label className="flex items-center gap-2"><input type="checkbox" checked={!!sup.isActive} onChange={(e) => setSup({ ...sup, isActive: e.target.checked })} />{L('We still buy from them', 'لسه بنشتري منه')}</label>}
            <Button className="w-full" disabled={op.isPending || (sup.name ?? '').trim().length < 2} onClick={() => op.mutate({ op: 'supplier', supplier: { id: sup.id, name: sup.name, phone: sup.phone ?? '', note: sup.note ?? '', isActive: sup.isActive ?? true } })}>{L('Save', 'حفظ')}</Button>
          </div></DialogContent></Dialog>
      )}
    </div>
  )
}

function StopDialog({ busy, onClose, onSave }: { busy: boolean; onClose: () => void; onSave: (note: string) => void }) {
  const [note, setNote] = useState('')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="sm:max-w-sm"><DialogHeader><DialogTitle>{L('Cancel the order', 'إلغاء الطلب')}</DialogTitle></DialogHeader>
      <Input value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('Why? e.g. not in the shop', 'ليه؟ مثلًا مش موجود عنده')} />
      <Button disabled={busy || note.trim().length < 3} onClick={() => onSave(note)}>{L('Cancel the order', 'الغِ الطلب')}</Button>
    </DialogContent></Dialog>
  )
}

function OrderDialog({ row, places, items, suppliers, onClose }: { row: Partial<Low>; places: Place[]; items: { id: string; nameAr: string; nameEn: string }[]; suppliers: Sup[]; onClose: () => void }) {
  const qc = useQueryClient(), first = row.cheapest ?? row.last ?? null
  const [v, setV] = useState({ itemId: row.itemId ?? '', campusId: row.campusId ?? places[0]?.id ?? '', supplierId: first?.id ?? '', qty: String(row.ask || 1), price: first ? String(first.price) : '' })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/inventory/supply', { method: 'POST', body: JSON.stringify({ op: 'order', itemId: v.itemId, campusId: v.campusId, supplierId: v.supplierId || null, qty: Number(v.qty), unitPrice: v.price ? Number(v.price) : null }) }),
    onSuccess: () => { notify.success(L('Written: it waits under «On the way»', 'اتسجل: مستني في «في الطريق»')); qc.invalidateQueries({ queryKey: ['inventory'] }); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const item = items.find((i) => i.id === v.itemId), s = suppliers.find((x) => x.id === v.supplierId)
  const known = [row.cheapest, row.last].find((p) => p?.id === v.supplierId)
  const text = orderText(item?.nameAr ?? row.itemAr ?? '', Number(v.qty) || 1, places.find((p) => p.id === v.campusId)?.name ?? '')
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}><DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md"><DialogHeader><DialogTitle>{L('Order', 'طلب')}{item ? `: ${L(item.nameEn || item.nameAr, item.nameAr)}` : ''}</DialogTitle></DialogHeader>
      <div className="grid grid-cols-2 gap-2 text-sm">
        {!row.itemId && <label className="col-span-2">{L('Item', 'الصنف')}<select className={selectCls} value={v.itemId} onChange={(e) => setV({ ...v, itemId: e.target.value })}><option value="">—</option>{items.map((i) => <option key={i.id} value={i.id}>{L(i.nameEn || i.nameAr, i.nameAr)}</option>)}</select></label>}
        <label className="col-span-2">{L('For', 'لمكان')}<select className={selectCls} value={v.campusId} onChange={(e) => setV({ ...v, campusId: e.target.value })}>{places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
        <label className="col-span-2">{L('From', 'من')}<select className={selectCls} value={v.supplierId} onChange={(e) => { const p = [row.cheapest, row.last].find((x) => x?.id === e.target.value); setV({ ...v, supplierId: e.target.value, price: p ? String(p.price) : '' }) }}><option value="">{L('Not decided', 'لسه')}</option>{suppliers.map((x) => <option key={x.id} value={x.id}>{x.name}{x.id === row.cheapest?.id ? L(' (cheapest)', ' (الأرخص)') : x.id === row.last?.id ? L(' (last time)', ' (آخر مرة)') : ''}</option>)}</select></label>
        <label>{L('How many', 'كام')}<Input inputMode="numeric" value={v.qty} onChange={(e) => setV({ ...v, qty: e.target.value.replace(/\D/g, '') })} /></label>
        <label>{L('Price of one', 'سعر الواحد')}<Input inputMode="decimal" value={v.price} onChange={(e) => setV({ ...v, price: e.target.value.replace(/[^\d.]/g, '') })} placeholder={known ? String(known.price) : ''} /></label>
        <p className="col-span-2 rounded-lg bg-slate-50 p-2 text-xs text-slate-700" dir="rtl">{text}</p>
        <a href={wa(s?.phone ?? null, text)} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center justify-center gap-1 rounded-md border border-slate-300 text-sm font-semibold"><MessageCircle className="h-4 w-4" />{L('Send it', 'ابعتها')}</a>
        <Button disabled={save.isPending || !v.itemId || !Number(v.qty)} onClick={() => save.mutate()}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('I ordered it', 'طلبته')}</Button>
      </div>
    </DialogContent></Dialog>
  )
}
