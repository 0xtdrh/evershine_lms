'use client'

/**
 * G1: the child's «نوفا» card — rank, the bar to the next rank, stars after the last one, latest badges. No ranking between
 * children (owner). A young child (≤ the setting, default 7) sees stars and pictures, no numbers (S1576). Nothing while off.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { notify } from '@/lib/notify'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { NovaStore } from './NovaStore'

type Card = {
  young: boolean; rank: { key: string; nameAr: string; nameEn: string; color: string } | null; next: { nameAr: string; nameEn: string } | null
  progress: number; left: number | null; stars: number; legend: boolean; xp: number | null; coins: number | null
  badges: { key: string; nameAr: string; nameEn: string; icon: string }[]
}

type My = null | {
  viewer: string
  studentId: string
  challenges: { id: string; kind: string; titleAr: string; titleEn: string; descAr: string; descEn: string; metric: string; target: number; progress: number; toDate: string; rewardXp: number; state: string; ended: boolean }[]
  team: { nameAr: string; nameEn: string; score: number; members: string[] } | null
  place: { group: string; place: number; of: number; toNext: number } | null
}

/** G2: the child's challenges, its team this month, its group's place in the branch (groups only — never children) */
function NovaChallenges({ studentId }: { studentId?: string }) {
  const qc = useQueryClient()
  const key = ['nova-my', studentId ?? 'me']
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<My>(`/api/nova/my${studentId ? `?studentId=${studentId}` : ''}`), staleTime: 60_000, retry: false })
  const [note, setNote] = useState<Record<string, string>>({})
  const claim = useMutation({
    mutationFn: (v: { id: string; studentId: string }) => fetchApi(`/api/nova/challenges/${v.id}`, { method: 'POST', body: JSON.stringify({ act: 'claim', studentId: v.studentId, note: note[v.id] ?? '' }) }),
    onSuccess: () => { notify.success(L('Sent — the instructor will confirm it 👏', 'اتبعت — المدرب هيأكده 👏')); void qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  const open = data.challenges.filter((c) => !c.ended || c.state === 'DONE')
  return (
    <div className="mt-3 space-y-2">
      {open.length > 0 && <ul className="space-y-2" data-testid="nova-challenges">{open.map((c) => (
        <li key={c.id} className="rounded-xl border border-slate-200 bg-white p-2 text-xs">
          <div className="flex items-center justify-between gap-2"><b className="text-sm">{c.kind === 'FAMILY' ? '🏠 ' : '🎯 '}{L(c.titleEn || c.titleAr, c.titleAr)}</b><span className="text-slate-500" dir="ltr">+{c.rewardXp}</span></div>
          {(c.descAr || c.descEn) && <p className="text-slate-600">{L(c.descEn || c.descAr, c.descAr)}</p>}
          {c.state === 'DONE' ? <p className="mt-1 font-bold text-emerald-700">{L('Done 🎉', 'خلص 🎉')}</p>
            : c.metric === 'CLAIM' ? (c.state === 'CLAIMED' ? <p className="mt-1 text-amber-700">{L('Waiting for the instructor to confirm', 'مستني المدرب يأكد')}</p>
              : data.viewer === 'PARENT' || data.viewer === 'STUDENT' ? (
                <div className="mt-1 flex gap-1"><input value={note[c.id] ?? ''} onChange={(e) => setNote({ ...note, [c.id]: e.target.value })} placeholder={L('What did you do? (optional)', 'عملتوا إيه؟ (اختياري)')} className="h-9 flex-1 rounded-lg border px-2" />
                  <button type="button" disabled={claim.isPending} onClick={() => claim.mutate({ id: c.id, studentId: data.studentId })} className="h-9 rounded-lg bg-indigo-600 px-3 font-bold text-white disabled:opacity-50" data-testid="nova-claim">{L('We did it', 'عملناه')}</button></div>) : null)
            : <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-200"><div className="h-full bg-emerald-500" style={{ width: `${Math.round((c.progress / c.target) * 100)}%` }} /></div>}
        </li>))}</ul>}
      {data.team && <p className="rounded-xl bg-white p-2 text-xs" data-testid="nova-team">👥 {L(`Team «${data.team.nameEn}» this month: ${data.team.members.join('، ')}`, `فريق «${data.team.nameAr}» الشهر ده: ${data.team.members.join('، ')}`)}</p>}
      {data.place && data.place.of > 1 && <p className="rounded-xl bg-white p-2 text-xs" data-testid="nova-place">🏁 {L(`Group ${data.place.group}: place ${data.place.place} of ${data.place.of} in the branch this week`, `جروب ${data.place.group}: المركز ${data.place.place} من ${data.place.of} في الفرع الأسبوع ده`)}{data.place.toNext > 0 && L(` — ${data.place.toNext} points a child to the next`, ` — ${data.place.toNext} نقطة للطفل على اللي قدامه`)}</p>}
    </div>
  )
}

export function NovaCard({ studentId }: { studentId?: string }) {
  const { data } = useQuery({ queryKey: ['nova-card', studentId ?? 'me'], queryFn: () => fetchApi<Card | null>(`/api/nova/card${studentId ? `?studentId=${studentId}` : ''}`), staleTime: 60_000, retry: false })
  if (!data) return null
  const c = data
  return (
    <section data-testid="nova-card" className="rounded-2xl border border-indigo-100 bg-gradient-to-br from-indigo-50 to-white p-4">
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-bold text-slate-900">✨ {L('Nova', 'نوفا')}</p>
        {c.coins != null && !c.young && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-800" dir="ltr">🪙 {c.coins}</span>}
      </div>
      {c.rank && (
        <p className="mt-2 text-lg font-extrabold" style={{ color: c.rank.color }} data-testid="nova-rank">
          {L(c.rank.nameEn, c.rank.nameAr)} {c.stars > 0 && '⭐'.repeat(Math.min(c.stars, 5))}{c.stars > 5 && ` ×${c.stars}`} {c.legend && L('· Nova legend', '· أسطورة نوفا')}
        </p>
      )}
      <div className="mt-2 h-3 overflow-hidden rounded-full bg-slate-200" role="progressbar" aria-valuenow={c.progress} aria-valuemin={0} aria-valuemax={100}>
        <div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${c.progress}%` }} />
      </div>
      {!c.young && c.left != null && (
        <p className="mt-1 text-xs text-slate-600">{c.next ? L(`${c.left} points to «${c.next.nameEn}»`, `فاضلك ${c.left} نقطة على «${c.next.nameAr}»`) : L(`${c.left} points to the next star`, `فاضلك ${c.left} نقطة على النجمة الجاية`)}</p>
      )}
      {c.badges.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2" data-testid="nova-badges">
          {c.badges.map((b) => <li key={b.key} title={L(b.nameEn, b.nameAr)} className="flex items-center gap-1 rounded-full border border-slate-200 bg-white px-2 py-1 text-xs"><span aria-hidden>{b.icon}</span>{!c.young && L(b.nameEn, b.nameAr)}</li>)}
        </ul>
      )}
      <NovaStore studentId={studentId} />
      <NovaChallenges studentId={studentId} />
    </section>
  )
}
