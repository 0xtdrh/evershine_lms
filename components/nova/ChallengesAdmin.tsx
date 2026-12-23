'use client'

/**
 * G2 tabs on /dashboard/nova: challenges (ready ones switched on in one tap, a new one, «we did it» claims to confirm, stop one)
 * and the groups race of a branch (groups only — never a child against a child).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'

type Ch = { id: string; kind: string; titleAr: string; titleEn: string; metric: string; target: number; scope: string; scopeId: string; groupName: string | null; fromDate: string; toDate: string; rewardXp: number; status: string; done: number }
type Claim = { id: string; challengeId: string; note: string | null; child: { firstName: string; lastName: string } | null; challenge: string }
type Ready = { i: number; kind: string; titleAr: string; titleEn: string; metric: string; target: number; rewardXp: number }
type Data = { on: boolean; challenges: Ch[]; claims: Claim[]; ready: Ready[]; canCompany: boolean; canEveryone?: boolean }
const KIND: Record<string, [string, string]> = { WEEKLY: ['Weekly', 'أسبوعي'], FAMILY: ['Family', 'عيلة'], GROUPS: ['Groups race', 'سباق الجروبات'], TEACHER: ['Instructor', 'المدرب'] }
/** S2082 (owner 22/12): family challenges are stopped — old ones still show their name in the list, but none can be made */
const NEW_KINDS = Object.entries(KIND).filter(([k]) => k !== 'FAMILY')
/** NV09 (22/12): «1 نجوم» → «1 نجمة» — the Arabic count follows the number */
const metricAr = (n: number, m: string) => m === 'STARS' ? `${arCount(n, AR_NOUN.star)} من المدرب` : m === 'ATTENDANCE' ? `${arCount(n, AR_NOUN.session)} حضور` : m === 'HOMEWORK' ? arCount(n, AR_NOUN.homework) : m === 'DAILY' ? `${arCount(n, AR_NOUN.day)} جيم المخ` : `${n} ${METRIC[m]?.[1] ?? m}`
const METRIC: Record<string, [string, string]> = { ATTENDANCE: ['sessions attended', 'حصص حضور'], HOMEWORK: ['homeworks', 'واجبات'], XP: ['points', 'نقطة'], STARS: ['stars from the instructor', 'نجوم من المدرب'], DAILY: ['brain-gym days', 'أيام جيم المخ'], CLAIM: ['«we did it»', '«عملناه»'] }
const input = 'h-10 w-full rounded-xl border border-slate-200 px-3 text-sm'

export function ChallengesTab() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['nova-ch'], queryFn: () => fetchApi<Data>('/api/nova/challenges') })
  const [scope, setScope] = useState({ scope: 'COMPANY', scopeId: '' })
  const [f, setF] = useState({ kind: 'TEACHER', titleAr: '', descAr: '', metric: 'CLAIM', target: 1, fromDate: '', toDate: '', rewardXp: 40 })
  const done = () => { void qc.invalidateQueries({ queryKey: ['nova-ch'] }) }
  // owner 22/12: «everybody» only for someone who works in every place; a scope the person may not use falls back to the first allowed one
  const scopes = !data ? [] : data.canCompany ? (data.canEveryone ? ['COMPANY', 'CAMPUS', 'GROUP'] : ['CAMPUS', 'GROUP']) : ['GROUP']
  const cur = scopes.includes(scope.scope) ? scope : { scope: scopes[0] ?? 'GROUP', scopeId: scope.scopeId }
  const post = useMutation({ mutationFn: (b: object) => fetchApi('/api/nova/challenges', { method: 'POST', body: JSON.stringify({ ...b, ...cur }) }), onSuccess: () => { notify.success(L('Challenge on 🎯', 'التحدي اشتغل 🎯')); done() }, onError: (e: Error) => notify.error(e.message) })
  const act = useMutation({ mutationFn: (v: { id: string; body: object; method?: string }) => fetchApi(`/api/nova/challenges/${v.id}`, { method: v.method ?? 'POST', body: JSON.stringify(v.body) }), onSuccess: () => { notify.success(L('Done', 'تم')); done() }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  return (
    <div className="space-y-4">
      <section className="flex flex-wrap items-end gap-2 rounded-2xl border bg-white p-3 text-sm">
        <label className="text-xs">{L('For', 'لـ')}<select value={cur.scope} onChange={(e) => setScope({ scope: e.target.value, scopeId: '' })} className={input}>{scopes.map((s) => <option key={s} value={s}>{s === 'COMPANY' ? L('Everybody', 'الكل') : s === 'CAMPUS' ? L('One branch', 'فرع واحد') : L('One group', 'جروب واحد')}</option>)}</select></label>
        {cur.scope !== 'COMPANY' && <label className="text-xs">{L('id (from the group / branch page)', 'الكود (من صفحة الجروب / الفرع)')}<input value={scope.scopeId} dir="ltr" onChange={(e) => setScope({ ...scope, scopeId: e.target.value.trim() })} className={input} data-testid="nova-ch-scope" /></label>}
      </section>
      {data.claims.length > 0 && (
        <section className="space-y-2" data-testid="nova-claims"><h3 className="text-sm font-bold">{L('«We did it» to confirm', '«عملناه» مستنية تأكيد')} ({data.claims.length})</h3>
          {data.claims.map((c) => <div key={c.id} className="flex flex-wrap items-center gap-2 rounded-xl border bg-amber-50 p-2 text-sm"><span className="flex-1"><b>{c.child ? `${c.child.firstName} ${c.child.lastName}` : ''}</b> · {c.challenge}{c.note && <span className="block text-xs text-slate-600">«{c.note}»</span>}</span>
            <button type="button" onClick={() => act.mutate({ id: c.challengeId, body: { act: 'decide', entryId: c.id, approve: true } })} className="h-9 rounded-lg bg-emerald-600 px-3 text-white">{L('Confirm', 'أكّد')}</button>
            <button type="button" onClick={() => act.mutate({ id: c.challengeId, body: { act: 'decide', entryId: c.id, approve: false } })} className="h-9 rounded-lg border px-3">{L('Not yet', 'لسه')}</button></div>)}
        </section>
      )}
      <section className="space-y-2"><h3 className="text-sm font-bold">{L('Ready challenges — this week in one tap', 'تحديات جاهزة — الأسبوع ده بضغطة')}</h3>
        <ul className="grid gap-2 sm:grid-cols-2">{data.ready.map((r) => <li key={r.i} className="flex items-center gap-2 rounded-xl border bg-white p-2 text-sm"><span className="flex-1"><b>{L(r.titleEn, r.titleAr)}</b><br /><span className="text-xs text-slate-500">{L(KIND[r.kind][0], KIND[r.kind][1])} · {L(`${r.target} ${METRIC[r.metric][0]}`, metricAr(r.target, r.metric))} · +{r.rewardXp}</span></span>
          <button type="button" disabled={post.isPending || (cur.scope !== 'COMPANY' && !cur.scopeId)} onClick={() => post.mutate({ ready: r.i })} className="h-9 rounded-lg bg-indigo-600 px-3 text-white disabled:opacity-50" data-testid="nova-ready">{L('Start', 'شغّل')}</button></li>)}</ul>
      </section>
      <section className="grid gap-2 rounded-2xl border bg-white p-3 sm:grid-cols-3">
        <h3 className="text-sm font-bold sm:col-span-3">{L('A new challenge', 'تحدي جديد')}</h3>
        <label className="text-xs">{L('Kind', 'النوع')}<select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })} className={input}>{NEW_KINDS.map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}</select></label>
        <label className="text-xs sm:col-span-2">{L('Title', 'العنوان')}<input value={f.titleAr} onChange={(e) => setF({ ...f, titleAr: e.target.value })} className={input} data-testid="nova-ch-title" /></label>
        <label className="text-xs sm:col-span-3">{L('What to do', 'المطلوب')}<input value={f.descAr} onChange={(e) => setF({ ...f, descAr: e.target.value })} className={input} /></label>
        <label className="text-xs">{L('Counted by', 'بيتحسب بـ')}<select value={f.metric} onChange={(e) => setF({ ...f, metric: e.target.value })} className={input}>{Object.entries(METRIC).map(([k, v]) => <option key={k} value={k}>{L(v[0], v[1])}</option>)}</select></label>
        <label className="text-xs">{L('Target', 'الهدف')}<input type="number" min={1} value={f.target} onChange={(e) => setF({ ...f, target: Number(e.target.value) })} className={input} /></label>
        <label className="text-xs">{L('Reward (points)', 'المكافأة (نقط)')}<input type="number" min={0} max={1000} value={f.rewardXp} onChange={(e) => setF({ ...f, rewardXp: Number(e.target.value) })} className={input} /></label>
        <label className="text-xs">{L('From', 'من')}<input type="date" value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value })} className={input} /></label>
        <label className="text-xs">{L('To', 'لحد')}<input type="date" value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} className={input} /></label>
        <button type="button" disabled={post.isPending || !f.titleAr || !f.fromDate || !f.toDate} onClick={() => post.mutate(f)} className="h-10 self-end rounded-xl bg-slate-900 font-bold text-white disabled:opacity-50" data-testid="nova-ch-save">{L('Start it', 'شغّله')}</button>
      </section>
      <ul className="divide-y rounded-2xl border bg-white text-sm">{data.challenges.map((c) => (
        <li key={c.id} className="flex flex-wrap items-center gap-2 p-3"><span className="flex-1"><b>{L(c.titleEn || c.titleAr, c.titleAr)}</b> <span className="text-xs text-slate-500">· {L(KIND[c.kind]?.[0] ?? c.kind, KIND[c.kind]?.[1] ?? c.kind)} · {c.groupName ?? (c.scope === 'COMPANY' ? L('everybody', 'الكل') : c.scope)} · <span dir="ltr">{c.fromDate} → {c.toDate}</span> · {L(`${c.done} done`, `${c.done} خلّصوه`)}</span></span>
          <span className={`rounded-full px-2 text-xs ${c.status === 'ACTIVE' ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-600'}`}>{c.status === 'ACTIVE' ? L('On', 'شغّال') : c.status === 'DONE' ? L('Ended', 'خلص') : L('Stopped', 'اتوقف')}</span>
          {c.status === 'ACTIVE' && <button type="button" onClick={async () => { if (await ask(L('Stop this challenge now?', 'توقف التحدي ده دلوقتي؟'))) act.mutate({ id: c.id, method: 'PATCH', body: { status: 'CLOSED' } }) }} className="rounded-lg border px-2 py-1 text-xs">{L('Stop', 'وقّف')}</button>}</li>))}
        {!data.challenges.length && <li className="p-4 text-center text-slate-500">{L('No challenges yet — start a ready one above.', 'لسه مفيش تحديات — شغّل واحد جاهز من فوق.')}</li>}</ul>
    </div>
  )
}

function Teams({ groupId }: { groupId: string }) {
  const { data } = useQuery({ queryKey: ['nova-teams', groupId], queryFn: () => fetchApi<{ teams: { nameAr: string; nameEn: string; members: { id: string; firstName: string }[]; score: number }[] }>(`/api/nova/teams?groupId=${groupId}`) })
  if (!data) return <p className="p-2 text-xs text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  return (
    <ul className="grid gap-2 p-2 sm:grid-cols-2" data-testid="nova-teams">{data.teams.map((t) => (
      <li key={t.nameEn} className="rounded-xl bg-slate-50 p-2 text-xs"><div className="flex justify-between"><b>👥 {L(t.nameEn, t.nameAr)}</b><span dir="ltr">{t.score}</span></div>
        <p className="mt-1 text-slate-600">{t.members.map((m) => m.firstName).join('، ')}</p></li>))}
      {!data.teams.length && <li className="text-xs text-slate-500">{L('No children in this group', 'مفيش أطفال في الجروب ده')}</li>}</ul>
  )
}

export function RaceTab() {
  const [campusId, setCampusId] = useState('')
  const [open, setOpen] = useState<string | null>(null)
  const { data } = useQuery({ queryKey: ['nova-race', campusId], queryFn: () => fetchApi<{ rows: { groupId: string; name: string; children: number; avg: number; place: number; toNext: number }[]; from?: string; to?: string }>(`/api/nova/race${campusId ? `?campusId=${campusId}` : ''}`) })
  const { data: campuses } = useQuery({ queryKey: ['campuses-lite'], queryFn: () => fetchApi<{ id: string; name: string }[]>('/api/campuses') })
  return (
    <section className="space-y-3" data-testid="nova-race">
      <label className="block text-sm">{L('Branch', 'الفرع')}<select value={campusId} onChange={(e) => setCampusId(e.target.value)} className={input}><option value="">{L('My branch', 'فرعي')}</option>{(Array.isArray(campuses) ? campuses : []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
      <p className="text-xs text-slate-500">{L('This week, average Nova points per child in each group — groups only, never a child against a child.', 'الأسبوع ده، متوسط نقط نوفا للطفل في كل جروب — جروبات بس، مش طفل قدام طفل.')} {data?.from && <span dir="ltr">({data.from} → {data.to})</span>}</p>
      <ol className="divide-y rounded-2xl border bg-white text-sm">{(data?.rows ?? []).map((r) => <li key={r.groupId}><button type="button" onClick={() => setOpen(open === r.groupId ? null : r.groupId)} aria-expanded={open === r.groupId} className="flex w-full items-center gap-3 p-3 text-start"><span className="w-8 text-center text-lg font-extrabold">{r.place === 1 ? '🥇' : r.place === 2 ? '🥈' : r.place === 3 ? '🥉' : r.place}</span><span className="flex-1 font-semibold">{r.name}</span><span className="text-xs text-slate-500">{L(`${r.children} children · teams ▾`, `${r.children} طفل · الفرق ▾`)}</span><b dir="ltr">{r.avg}</b></button>{open === r.groupId && <Teams groupId={r.groupId} />}</li>)}
        {data && !data.rows.length && <li className="p-4 text-center text-slate-500">{L('No points this week yet', 'لسه مفيش نقط الأسبوع ده')}</li>}</ol>
    </section>
  )
}
