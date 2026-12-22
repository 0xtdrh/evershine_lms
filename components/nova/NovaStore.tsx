'use client'

/** G3: inside the child's Nova card — avatar + own goal, the season pass (own points only), and the rewards store (coins, never money). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'

type Item = { id: string; kind: string; titleAr: string; titleEn: string; emoji: string; price: number; stock: number | null; owned: boolean; why: string }
type S = null | {
  balance: number; avatar: string | null; goal: string | null; viewer: string; items: Item[]
  mine: { id: string; status: string; price: number; createdAt: string; item: Item | null }[]
  season: null | { nameAr: string; nameEn: string; theme: string; toDate: string; prizeAr: string; prizeEn: string; tier: number; tiers: number; into: number; need: number; done: boolean; tierCoins: number }
}
const WHY: Record<string, [string, string]> = { NOT_ENOUGH: ['Not enough coins', 'العملات مش كفاية'], NO_STOCK: ['Sold out', 'خلص'], OWNED: ['Yours', 'بتاعك'] }
const STATUS: Record<string, [string, string]> = { REQUESTED: ['Waiting to be handed over', 'مستني التسليم'], DELIVERED: ['Received', 'اتسلّم'], CANCELLED: ['Cancelled — coins back', 'اتلغى — العملات رجعت'] }

export function NovaStore({ studentId }: { studentId?: string }) {
  const qc = useQueryClient()
  const key = ['nova-store', studentId ?? 'me']
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<S>(`/api/nova/my-store${studentId ? `?studentId=${studentId}` : ''}`), staleTime: 60_000, retry: false })
  const [open, setOpen] = useState(false)
  const [goal, setGoal] = useState<string | null>(null)
  const done = () => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['nova-card'] }) }
  const take = useMutation({ mutationFn: (itemId: string) => fetchApi('/api/nova/my-store', { method: 'POST', body: JSON.stringify({ act: 'take', itemId, studentId }) }), onSuccess: () => { notify.success(L('Done 🎉', 'تمام 🎉')); done() }, onError: (e: Error) => notify.error(e.message) })
  const prof = useMutation({ mutationFn: (p: { avatarId?: string | null; goal?: string | null }) => fetchApi('/api/nova/my-store', { method: 'POST', body: JSON.stringify({ act: 'profile', studentId, ...p }) }), onSuccess: () => { setGoal(null); done() }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  const can = data.viewer === 'STUDENT' || data.viewer === 'PARENT'
  const avatars = data.items.filter((i) => i.kind === 'AVATAR' && (i.price === 0 || i.owned))
  const s = data.season
  return (
    <div className="mt-3 space-y-3" data-testid="nova-store">
      <div className="flex items-center gap-3">
        <span className="flex h-12 w-12 items-center justify-center rounded-full bg-white text-2xl shadow-sm" aria-hidden>{data.avatar ?? '🙂'}</span>
        <div className="min-w-0 flex-1">
          {goal === null ? <button type="button" disabled={!can} onClick={() => setGoal(data.goal ?? '')} className="text-start text-sm text-slate-700" data-testid="nova-goal">🎯 {data.goal ?? (can ? L('Write your goal…', 'اكتب هدفك…') : '—')}</button>
            : <form className="flex gap-1" onSubmit={(e) => { e.preventDefault(); prof.mutate({ goal }) }}><input value={goal} maxLength={120} onChange={(e) => setGoal(e.target.value)} className="h-9 min-w-0 flex-1 rounded-lg border px-2 text-sm" autoFocus /><button className="rounded-lg bg-indigo-600 px-3 text-sm text-white" disabled={prof.isPending}>{L('Save', 'احفظ')}</button></form>}
          {can && avatars.length > 0 && <div className="mt-1 flex flex-wrap gap-1">{avatars.map((a) => <button key={a.id} type="button" aria-label={L(a.titleEn, a.titleAr)} onClick={() => prof.mutate({ avatarId: a.id })} className={`h-8 w-8 rounded-full border text-lg ${data.avatar === a.emoji ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200 bg-white'}`}>{a.emoji}</button>)}</div>}
        </div>
      </div>
      {s && (
        <div className="rounded-xl border border-violet-100 bg-violet-50 p-3" data-testid="nova-season">
          <p className="text-sm font-bold">{s.theme} {L(s.nameEn || s.nameAr, s.nameAr)} <span className="text-xs font-normal text-slate-500" dir="ltr">· {L('until', 'لحد')} {s.toDate}</span></p>
          <div className="mt-2 flex gap-0.5">{Array.from({ length: s.tiers }, (_, i) => <span key={i} className={`h-2.5 flex-1 rounded-full ${i < s.tier ? 'bg-violet-500' : 'bg-violet-200'}`} />)}</div>
          <p className="mt-1 text-xs text-slate-600">{s.done ? L('You finished the season pass! 🏆', 'خلّصت باس الموسم! 🏆') : L(`Level ${s.tier}/${s.tiers} — ${s.need} points to the next (+${s.tierCoins} 🪙)`, `مستوى ${s.tier}/${s.tiers} — فاضل ${s.need} نقطة على اللي بعده (+${s.tierCoins} 🪙)`)}</p>
          {(s.prizeAr || s.prizeEn) && <p className="mt-1 text-xs text-violet-800">🎁 {L(s.prizeEn || s.prizeAr, s.prizeAr)}</p>}
        </div>
      )}
      {data.items.some((i) => i.kind !== 'AVATAR' || i.price > 0) && (
        <button type="button" onClick={() => setOpen(!open)} className="flex h-11 w-full items-center justify-center gap-2 rounded-xl border border-amber-200 bg-amber-50 text-sm font-bold text-amber-900" data-testid="nova-store-open">🛍️ {L('Rewards store', 'متجر المكافآت')} · 🪙 <span dir="ltr">{data.balance}</span></button>
      )}
      {open && (
        <div className="space-y-2">
          <ul className="grid grid-cols-2 gap-2">{data.items.filter((i) => i.kind !== 'AVATAR' || i.price > 0).map((i) => (
            <li key={i.id} className="rounded-xl border bg-white p-2 text-center">
              <p className="text-2xl" aria-hidden>{i.emoji}</p><p className="text-sm font-semibold">{L(i.titleEn || i.titleAr, i.titleAr)}</p>
              <p className="text-xs text-amber-800" dir="ltr">🪙 {i.price}</p>
              {can && <button type="button" disabled={i.why !== 'OK' || take.isPending} onClick={() => take.mutate(i.id)} className="mt-1 h-9 w-full rounded-lg bg-amber-500 text-xs font-bold text-white disabled:bg-slate-200 disabled:text-slate-500" data-testid="nova-store-take">{i.why === 'OK' ? L('Take it', 'خده') : L(...(WHY[i.why] ?? ['Not now', 'مش دلوقتي']))}</button>}
            </li>))}</ul>
          {data.mine.length > 0 && <ul className="divide-y rounded-xl border bg-white text-xs">{data.mine.slice(0, 8).map((r) => <li key={r.id} className="flex justify-between p-2"><span>{r.item?.emoji} {r.item ? L(r.item.titleEn || r.item.titleAr, r.item.titleAr) : ''}</span><span className="text-slate-500">{L(...(STATUS[r.status] ?? [r.status, r.status]))}</span></li>)}</ul>}
        </div>
      )}
    </div>
  )
}
