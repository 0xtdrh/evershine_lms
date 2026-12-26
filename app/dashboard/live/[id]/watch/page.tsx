'use client'

/** 3-أ (S197) — a supervisor watches a live lesson of his places from his own device: view only, nothing shows in the class. */
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'
import { LiveStep } from '@/components/live/LiveStep'
import type { Block } from '@/components/curriculum/BlockView'
import { PART_LABEL, spentMinutes, type PartLog, type PartType } from '@/lib/lesson-plan/rules'
import { STATUS_LABEL, type TeamStatus } from '@/lib/lesson-plan/team-rules'

interface Look { explain: number | null; manage: number | null; follow: number | null; practice: number | null; note: string | null }
interface View { id: string; group: string; lesson: string; number: number; by: string; step: number; endedAt: string | null; devices: Record<string, number>; teams: { number: number; status: TeamStatus; point: number; stuckOn: string | null }[]; running: PartLog | null; logs: { title: string; type: PartType; status: string; spent: number; planned: number }[]; left: { title: string; type: PartType; minutes: number }[]; mine: Look | null; content?: { steps: Block[] } | null }
const box = 'rounded-2xl border border-slate-200 bg-white p-3 text-sm'

export default function WatchLive() {
  const { pick } = useI18n()
  const { id } = useParams<{ id: string }>()
  const first = useQuery({ queryKey: ['live-watch-content', id], queryFn: () => fetchApi<View>(`/api/live/${id}/watch?content=1`), staleTime: Infinity, retry: false })
  const { data: now } = useQuery({ queryKey: ['live-watch', id], queryFn: () => fetchApi<View>(`/api/live/${id}/watch`), refetchInterval: 5000, enabled: !!first.data })
  const [look, setLook] = useState<Look>({ explain: null, manage: null, follow: null, practice: null, note: null })
  useEffect(() => { if (first.data?.mine) setLook(first.data.mine) }, [first.data])
  const save = useMutation({ mutationFn: () => fetchApi(`/api/live/${id}/watch`, { method: 'POST', body: JSON.stringify(look) }), onSuccess: () => notify.success(L('Saved', 'اتحفظ')), onError: (e: Error) => notify.error(e.message) })
  if (first.error) return <p className="p-4 text-sm text-rose-600">{(first.error as Error).message}</p>
  if (!first.data) return <PageSkeleton variant="list" rows={4} />
  const d = now ?? first.data, steps = first.data.content?.steps ?? [], step = steps[Math.min(d.step, steps.length - 1)]
  return (
    <div className="mx-auto max-w-5xl space-y-3 p-3">
      <div><p className="text-xs text-slate-500">{d.group} · {d.by} · 👁 {L('view only', 'مشاهدة بس')}</p><h1 className="text-lg font-bold text-slate-900">{d.number}. {d.lesson}</h1></div>
      {d.endedAt && <p className={box}>{L('The live lesson ended', 'الحصة المباشرة خلصت')}</p>}
      <div className="grid gap-3 lg:grid-cols-3">
        <div className={`${box} lg:col-span-2`}><p className="mb-2 text-xs text-slate-500">{L('On the class screen now', 'اللي على شاشة الفصل دلوقتي')}{!!steps.length && ` · ${d.step + 1} / ${steps.length}`}</p>{step ? <LiveStep block={step} /> : <p className="text-slate-500">—</p>}</div>
        <div className="space-y-3">
          <div className={box}><p className="mb-1 font-semibold">🧭 {L('Lesson plan', 'خطة الحصة')}</p>
            {d.running && <p className="rounded-xl bg-indigo-50 p-2 text-indigo-900">▶ {d.running.title} · {spentMinutes(d.running)}′ / {d.running.planned}′</p>}
            {d.logs.filter((l) => l.status !== 'RUNNING').map((l, i) => <p key={i} className="flex justify-between py-1 text-slate-700"><span>{l.status === 'DONE' ? '✓' : l.status === 'ADDED' ? '+' : '↷'} {l.title}</span>{l.status === 'DONE' && <span className="text-xs text-slate-500">{l.spent}′ / {l.planned}′</span>}</p>)}
            {d.left.map((p, i) => <p key={i} className="flex justify-between py-1 text-slate-400"><span>{PART_LABEL[p.type][2]} {p.title}</span><span className="text-xs">{p.minutes}′</span></p>)}
            {!d.running && !d.logs.length && !d.left.length && <p className="text-slate-500">{L('This session has no plan.', 'الحصة دي مالهاش خطة.')}</p>}
          </div>
          <div className={box}><p className="font-semibold">{L('Devices', 'الأجهزة')}</p><p className="text-slate-600">{([['FOLLOWING', L('following', 'متابع')], ['BEHIND', L('behind', 'ورا')], ['AWAY', L('left the page', 'خرج من الصفحة')], ['GONE', L('not connected', 'مش متصل')], ['WAITING', L('waiting', 'مستني')]] as const).filter(([k]) => d.devices[k]).map(([k, t]) => `${t} ${d.devices[k]}`).join(' · ') || '—'}</p></div>
          {!!d.teams.length && <div className={box}><p className="font-semibold">{L('Teams', 'الفرق')}</p>{d.teams.map((t) => <p key={t.number} className="flex items-center justify-between py-1"><span>{t.number}{t.stuckOn ? ` · ${t.stuckOn}` : ''}</span><span className={`rounded-full px-2 py-0.5 text-xs ${STATUS_LABEL[t.status][2]}`}>{pick(STATUS_LABEL[t.status][0], STATUS_LABEL[t.status][1])}</span></p>)}</div>}
          <div className={`${box} space-y-2`}><p className="font-semibold">{L('Your quick marks', 'تقييمك السريع')}</p>
            {([['explain', L('Explaining', 'الشرح')], ['manage', L('Running the class', 'إدارة الحصة')], ['follow', L('Following the plan', 'المشي على الخطة')], ['practice', L('Practical work', 'العملي')]] as const).map(([k, t]) => <div key={k} className="flex items-center gap-1"><span className="flex-1">{t}</span>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={`${t} ${n}`} className={`min-h-9 w-8 rounded-lg ${look[k] === n ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`} onClick={() => setLook({ ...look, [k]: look[k] === n ? null : n })}>{n}</button>)}</div>)}
            <textarea aria-label={L('A note', 'ملاحظة')} className="min-h-[60px] w-full rounded-md border border-slate-200 bg-white p-2" maxLength={2000} placeholder={L('A note (managers only)', 'ملاحظة (للمديرين بس)')} value={look.note ?? ''} onChange={(e) => setLook({ ...look, note: e.target.value })} />
            <Button className="w-full" disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
          </div>
        </div>
      </div>
    </div>
  )
}
