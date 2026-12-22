'use client'

/** G3: the «Store & seasons» tab of /dashboard/nova — numbers, things to hand over, the items (ready list in one tap), the seasons. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

type Item = { id: string; kind: string; titleAr: string; titleEn: string; emoji: string; price: number; stock: number | null; campusId: string | null; active: boolean }
type Season = { id: string; nameAr: string; nameEn: string; theme: string; fromDate: string; toDate: string; tierXp: number; tiers: number; tierCoins: number; prizeAr: string }
type D = {
  on: boolean; items: Item[]; seasons: Season[]; canEdit: boolean; canDeliver: boolean
  numbers: { given: number; spent: number; waiting: number; top: { titleAr?: string; titleEn?: string; emoji?: string; count: number }[] }
  waiting: { id: string; price: number; createdAt: string; child: { firstName: string; lastName: string } | null; item: Item | null }[]
}
const inp = 'h-10 w-full rounded-xl border border-slate-200 px-3 text-sm'
const KINDS: Record<string, [string, string]> = { REWARD: ['Reward', 'مكافأة'], AVATAR: ['Avatar', 'أفاتار'], EXTRA: ['Extra session', 'حصة زيادة'] }

export function StoreAdmin() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['nova-store-admin'], queryFn: () => fetchApi<D>('/api/nova/store') })
  const [it, setIt] = useState({ kind: 'REWARD', titleAr: '', titleEn: '', emoji: '🎁', price: 100, stock: '' })
  const [se, setSe] = useState({ nameAr: '', theme: '🌌', fromDate: '', toDate: '', tierXp: 300, tiers: 10, tierCoins: 20, prizeAr: '' })
  const post = useMutation({ mutationFn: (b: object) => fetchApi('/api/nova/store', { method: 'POST', body: JSON.stringify(b) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['nova-store-admin'] }) }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  const n = data.numbers
  return (
    <div className="space-y-4" data-testid="nova-store-admin">
      <section className="grid grid-cols-3 gap-2">{[[L('Coins given', 'عملات اتدّت'), n.given], [L('Coins spent', 'عملات اتصرفت'), n.spent], [L('To hand over', 'مستني التسليم'), n.waiting]].map(([k, x]) => <div key={String(k)} className="rounded-2xl border bg-white p-3 text-center"><b className="block text-lg" dir="ltr">{x}</b><span className="text-xs text-slate-500">{k}</span></div>)}</section>
      {n.top.length > 0 && <p className="text-xs text-slate-600">{L('Most taken:', 'الأكتر طلبًا:')} {n.top.map((t) => `${t.emoji ?? ''} ${L(t.titleEn || t.titleAr || '', t.titleAr ?? '')} (${t.count})`).join(' · ')}</p>}
      {data.waiting.length > 0 && (
        <section className="rounded-2xl border bg-white p-3"><h3 className="mb-2 text-sm font-bold">{L('Hand these over', 'سلّم دول')}</h3>
          <ul className="divide-y text-sm">{data.waiting.map((w) => <li key={w.id} className="flex flex-wrap items-center gap-2 py-2"><span className="flex-1">{w.item?.emoji} {w.item?.titleAr} — {w.child ? `${w.child.firstName} ${w.child.lastName}` : ''}</span>
            {data.canDeliver && <><button type="button" disabled={post.isPending} onClick={() => post.mutate({ act: 'decide', id: w.id, ok: true })} className="rounded-lg bg-emerald-600 px-3 py-1 text-xs text-white" data-testid="nova-deliver">{L('Handed over', 'اتسلّم')}</button>
              <button type="button" disabled={post.isPending} onClick={() => post.mutate({ act: 'decide', id: w.id, ok: false })} className="rounded-lg border px-3 py-1 text-xs">{L('Cancel (coins back)', 'إلغاء (العملات ترجع)')}</button></>}</li>)}</ul></section>
      )}
      <section className="rounded-2xl border bg-white p-3"><div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-bold">{L('Store items', 'حاجات المتجر')}</h3>
        {data.canEdit && <button type="button" onClick={() => post.mutate({ act: 'ready' })} className="rounded-lg border px-3 py-1 text-xs" data-testid="nova-store-ready">{L('Add the ready list', 'ضيف القايمة الجاهزة')}</button>}</div>
        <ul className="divide-y text-sm">{data.items.map((i) => <li key={i.id} className={`flex items-center gap-2 py-2 ${i.active ? '' : 'opacity-50'}`}><span className="text-xl">{i.emoji}</span><span className="flex-1">{i.titleAr} <span className="text-xs text-slate-500">· {L(...(KINDS[i.kind] ?? [i.kind, i.kind]))}{i.stock !== null && ` · ${L('left', 'باقي')} ${i.stock}`}</span></span><span dir="ltr" className="text-xs">🪙 {i.price}</span>
          {data.canEdit && <button type="button" onClick={() => post.mutate({ act: 'item', id: i.id, ...i, active: !i.active })} className="rounded-lg border px-2 py-1 text-xs">{i.active ? L('Hide', 'إخفاء') : L('Show', 'إظهار')}</button>}</li>)}</ul>
        {data.canEdit && <form className="mt-3 grid gap-2 sm:grid-cols-6" onSubmit={(e) => { e.preventDefault(); post.mutate({ act: 'item', ...it, stock: it.stock === '' ? null : Number(it.stock) }) }}>
          <select value={it.kind} onChange={(e) => setIt({ ...it, kind: e.target.value })} className={inp}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}</select>
          <input value={it.emoji} onChange={(e) => setIt({ ...it, emoji: e.target.value })} className={inp} aria-label={L('Picture', 'الصورة')} />
          <input value={it.titleAr} onChange={(e) => setIt({ ...it, titleAr: e.target.value })} placeholder={L('Name (Arabic)', 'الاسم')} className={`${inp} sm:col-span-2`} required />
          <input type="number" min={0} value={it.price} onChange={(e) => setIt({ ...it, price: Number(e.target.value) })} className={inp} aria-label={L('Price in coins', 'السعر بالعملات')} />
          <input type="number" min={0} value={it.stock} onChange={(e) => setIt({ ...it, stock: e.target.value })} placeholder={L('Stock (empty = no limit)', 'المخزون (فاضي = مفتوح)')} className={inp} />
          <button className="h-10 rounded-xl bg-slate-900 text-sm font-bold text-white sm:col-span-6" disabled={post.isPending}>{L('Add', 'ضيف')}</button></form>}
      </section>
      <section className="rounded-2xl border bg-white p-3"><h3 className="mb-2 text-sm font-bold">{L('Seasons', 'المواسم')}</h3>
        <ul className="divide-y text-sm">{data.seasons.map((s) => <li key={s.id} className="py-2">{s.theme} {s.nameAr} <span dir="ltr" className="text-xs text-slate-500">{s.fromDate} → {s.toDate}</span> <span className="text-xs text-slate-500">· {s.tiers} × {s.tierXp} · +{s.tierCoins} 🪙</span></li>)}</ul>
        {data.canEdit && <form className="mt-3 grid gap-2 sm:grid-cols-4" onSubmit={(e) => { e.preventDefault(); post.mutate({ act: 'season', ...se }) }}>
          <input value={se.theme} onChange={(e) => setSe({ ...se, theme: e.target.value })} className={inp} aria-label={L('Theme', 'الثيم')} />
          <input value={se.nameAr} onChange={(e) => setSe({ ...se, nameAr: e.target.value })} placeholder={L('Season name', 'اسم الموسم')} className={`${inp} sm:col-span-3`} required />
          <label className="text-xs">{L('From', 'من')}<input type="date" value={se.fromDate} onChange={(e) => setSe({ ...se, fromDate: e.target.value })} className={inp} required /></label>
          <label className="text-xs">{L('To', 'لحد')}<input type="date" value={se.toDate} onChange={(e) => setSe({ ...se, toDate: e.target.value })} className={inp} required /></label>
          <label className="text-xs">{L('Points per level', 'نقط كل مستوى')}<input type="number" value={se.tierXp} onChange={(e) => setSe({ ...se, tierXp: Number(e.target.value) })} className={inp} /></label>
          <label className="text-xs">{L('Coins per level', 'عملات كل مستوى')}<input type="number" value={se.tierCoins} onChange={(e) => setSe({ ...se, tierCoins: Number(e.target.value) })} className={inp} /></label>
          <input value={se.prizeAr} onChange={(e) => setSe({ ...se, prizeAr: e.target.value })} placeholder={L('Prize at the end (optional)', 'جايزة آخر الموسم (اختياري)')} className={`${inp} sm:col-span-4`} />
          <button className="h-10 rounded-xl bg-slate-900 text-sm font-bold text-white sm:col-span-4" disabled={post.isPending}>{L('Add the season', 'ضيف الموسم')}</button></form>}
      </section>
    </div>
  )
}
