'use client'

/** S144: monthly challenges — students enter (waits for the instructor), staff create them and pick the winners (stamp + discount). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoDateTimeToUtc, cairoMidnight, cairoToday } from '@/lib/dates/cairo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Composer } from './Composer'
import type { Post } from './PostCard'

interface Ch {
  id: string; titleEn: string; titleAr: string; bodyEn: string | null; bodyAr: string | null; scope: string; startsAt: string; endsAt: string; status: string
  open: boolean; entries: number; myEntry: string | null; winners: { place: number; name: string; postId: string }[]; stampId: string | null; discountTypeId: string | null
}
interface Data { challenges: Ch[]; stamps: { id: string; nameEn: string; nameAr: string; icon: string }[]; discounts: { id: string; name: string }[] }
const day = (d: string) => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

function Winners({ c, onDone }: { c: Ch; onDone: () => void }) {
  const { data } = useQuery({ queryKey: ['community', 'entries', c.id], queryFn: () => fetchApi<{ posts: Post[] }>(`/api/community?scope=${encodeURIComponent(c.scope)}&challengeId=${c.id}`) })
  const [picks, setPicks] = useState<string[]>([])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/community/challenges', { method: 'POST', body: JSON.stringify({ winners: { challengeId: c.id, picks: picks.map((postId, i) => ({ postId, place: i + 1 })) } }) }),
    onSuccess: () => { notify.success(L('Winners picked — families told', 'الفايزين اتختاروا — والعائلات اتبلّغت')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const entries = (data?.posts ?? []).filter((p) => p.status === 'APPROVED')
  return (
    <div className="space-y-2 rounded-xl bg-slate-50 p-2 text-sm">
      <p className="text-xs text-slate-500">{L('Tap the winners in order (1st, 2nd…).', 'دوس على الفايزين بالترتيب (الأول، التاني…).')}</p>
      {!entries.length && <p className="text-xs text-slate-400">{L('No shared entries yet.', 'لسه مفيش مشاركات منشورة.')}</p>}
      {entries.map((e) => { const i = picks.indexOf(e.id); return (
        <button key={e.id} type="button" onClick={() => setPicks(i >= 0 ? picks.filter((x) => x !== e.id) : [...picks, e.id])} className={`flex min-h-10 w-full items-center gap-2 rounded-lg border px-2 text-start ${i >= 0 ? 'border-amber-400 bg-amber-50' : 'border-slate-200 bg-white'}`}>
          <span className="w-6 text-center font-bold">{i >= 0 ? i + 1 : '·'}</span><span className="min-w-0 flex-1 truncate">{e.title}</span><span className="text-xs text-slate-500">{e.author}</span>
        </button>
      ) })}
      <Button size="sm" disabled={!picks.length || save.isPending} onClick={() => save.mutate()}>{L('Confirm the winners', 'أكّد الفايزين')}</Button>
    </div>
  )
}

export function Challenges({ who, scopes, canCreate }: { who: string; scopes: { key: string; name: string }[]; canCreate: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['community-challenges'], queryFn: () => fetchApi<Data>('/api/community/challenges') })
  const [entering, setEntering] = useState<Ch | null>(null)
  const [judging, setJudging] = useState<string | null>(null)
  const [form, setForm] = useState<null | { titleAr: string; bodyAr: string; scope: string; startsAt: string; endsAt: string; stampId: string; discountTypeId: string }>(null)
  const refresh = () => { qc.invalidateQueries({ queryKey: ['community-challenges'] }); qc.invalidateQueries({ queryKey: ['community'] }) }
  const save = useMutation({
    mutationFn: () => fetchApi('/api/community/challenges', { method: 'POST', body: JSON.stringify({ ...form, startsAt: cairoMidnight(form!.startsAt).toISOString(), endsAt: cairoDateTimeToUtc(form!.endsAt, '23:59').toISOString(), stampId: form!.stampId || null, discountTypeId: form!.discountTypeId || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setForm(null); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={3} title={false} />
  const box = 'h-11 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
  return (
    <div className="space-y-3">
      {canCreate && !form && <Button size="sm" variant="outline" onClick={() => setForm({ titleAr: '', bodyAr: '', scope: 'COMPANY', startsAt: cairoToday(), endsAt: cairoToday(), stampId: '', discountTypeId: '' })}>+ {L('New challenge', 'تحدي جديد')}</Button>}
      {form && (
        <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
          <Input className="h-11" placeholder={L('Challenge name (e.g. «Build a game in Scratch»)', 'اسم التحدي (مثلاً «اعمل لعبة بسكراتش»)')} value={form.titleAr} onChange={(e) => setForm({ ...form, titleAr: e.target.value })} />
          <textarea className="min-h-[70px] w-full rounded-md border border-slate-200 p-2" placeholder={L('What to build, the rules…', 'المطلوب والقواعد…')} value={form.bodyAr} onChange={(e) => setForm({ ...form, bodyAr: e.target.value })} />
          <select className={box} value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>{scopes.map((s) => <option key={s.key} value={s.key}>{s.name}</option>)}</select>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-500">{L('From', 'من')}<input type="date" className={box} value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
            <label className="text-xs text-slate-500">{L('To', 'لحد')}<input type="date" className={box} value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></label>
          </div>
          <select className={box} value={form.stampId} onChange={(e) => setForm({ ...form, stampId: e.target.value })}><option value="">{L('Prize stamp: none', 'ختم الجايزة: مفيش')}</option>{data.stamps.map((s) => <option key={s.id} value={s.id}>{s.icon} {L(s.nameEn, s.nameAr || s.nameEn)}</option>)}</select>
          <select className={box} value={form.discountTypeId} onChange={(e) => setForm({ ...form, discountTypeId: e.target.value })}><option value="">{L('Prize discount: none', 'خصم الجايزة: مفيش')}</option>{data.discounts.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}</select>
          <div className="flex gap-2"><Button disabled={form.titleAr.trim().length < 3 || save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button><Button variant="ghost" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button></div>
        </div>
      )}
      {!data.challenges.length && <p className="py-6 text-center text-sm text-slate-500">{L('No challenges yet.', 'لسه مفيش تحديات.')}</p>}
      {data.challenges.map((c) => (
        <div key={c.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <div className="flex items-start justify-between gap-2">
            <div><p className="font-semibold text-slate-900">🏆 {L(c.titleEn, c.titleAr)}</p><p className="text-xs text-slate-500">{day(c.startsAt)} → {day(c.endsAt)} · {c.entries} {L('entries', 'مشاركة')} · {scopes.find((s) => s.key === c.scope)?.name ?? ''}</p></div>
            <span className={`shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold ${c.open ? 'bg-emerald-100 text-emerald-800' : c.status === 'DONE' ? 'bg-slate-100 text-slate-600' : 'bg-amber-100 text-amber-800'}`}>{c.open ? L('Open', 'مفتوح') : c.status === 'DONE' ? L('Finished', 'خلص') : L('Picking winners', 'بنختار الفايزين')}</span>
          </div>
          {(c.bodyAr || c.bodyEn) && <p className="whitespace-pre-wrap text-slate-700">{L(c.bodyEn || c.bodyAr || '', c.bodyAr || c.bodyEn || '')}</p>}
          {!!c.winners.length && <p className="text-sm">{c.winners.map((w) => `${w.place === 1 ? '🥇' : w.place === 2 ? '🥈' : w.place === 3 ? '🥉' : `${w.place}.`} ${w.name}`).join('   ')}</p>}
          {who === 'STUDENT' && c.open && !c.myEntry && (entering?.id === c.id ? <Composer kind="ENTRY" scope={c.scope} challengeId={c.id} onDone={() => { setEntering(null); refresh() }} /> : <Button size="sm" onClick={() => setEntering(c)}>{L('Enter the challenge', 'شارك في التحدي')}</Button>)}
          {who === 'STUDENT' && c.myEntry && <p className="text-xs font-semibold text-indigo-700">{c.myEntry === 'PENDING' ? L('Your entry waits for review', 'مشاركتك مستنية المراجعة') : c.myEntry === 'APPROVED' ? L('You are in ✔', 'إنت مشارك ✔') : L('Your entry was not shared', 'مشاركتك مااتنشرتش')}</p>}
          {who === 'STAFF' && c.status !== 'DONE' && (judging === c.id ? <Winners c={c} onDone={() => { setJudging(null); refresh() }} /> : <Button size="sm" variant="outline" onClick={() => setJudging(c.id)}>{L('Pick the winners', 'اختار الفايزين')}</Button>)}
        </div>
      ))}
    </div>
  )
}
