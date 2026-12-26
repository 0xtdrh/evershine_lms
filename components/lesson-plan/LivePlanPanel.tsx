'use client'

/**
 * 3-أ (S194 S195) — the plan on the instructor's remote: the part now with a calm grey clock (a guide, never red), the next part,
 * «wait ⏸» with a reason, skipping (never a «must»), «I added something», «help me catch up».
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { isTeamPart, NEED_LABEL, PART_LABEL, SKIP_REASONS, spentMinutes, WAIT_REASONS, type LessonPlan, type PartLog, type PlanPart } from '@/lib/lesson-plan/rules'
import { StarButtons, useNova } from '@/components/nova/StarButtons'
import { cairoToday } from '@/lib/dates/cairo'
import { TeamBoard } from './TeamBoard'

interface Last { by: string; date: string; left: { title: string; titleEn: string; reason: string | null }[]; note: string | null }
interface View { plan: LessonPlan; marks: { key: string; ar: string; en: string }[]; now: number; running: PartLog | null; next: PlanPart | null; left: string[]; catchUp: string[]; logs: (PartLog & { id: string; spent: number })[]; leftOver: { id: string; names: string; point: number }[] }
const box = 'space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm'

export function LivePlanPanel({ liveId, groupId, kids = [] }: { liveId: string; groupId?: string; kids?: { studentId: string; name: string }[] }) {
  const { pick } = useI18n()
  const qc = useQueryClient(), key = ['live-plan', liveId]
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<View | null>(`/api/live/${liveId}/plan`), refetchInterval: 6000, retry: false })
  const { data: last } = useQuery({ queryKey: ['live-plan-last', liveId], queryFn: () => fetchApi<Last | null>(`/api/live/${liveId}/plan?last=1`), staleTime: Infinity, retry: false })
  const { data: nova } = useNova(groupId ?? '', cairoToday())
  const [ask, setAsk] = useState<{ kind: 'SKIP' | 'WAIT' | 'ADD' | 'SAFETY'; part?: PlanPart } | null>(null)
  const [note, setNote] = useState('')
  const [ticked, setTicked] = useState<string[]>([])
  const [help, setHelp] = useState(false)
  const [, beat] = useState(0)
  useEffect(() => { const t = setInterval(() => beat((n) => n + 1), 20_000); return () => clearInterval(t) }, [])
  const act = useMutation({
    mutationFn: (v: Record<string, unknown>) => fetchApi(`/api/live/${liveId}/plan`, { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => { setAsk(null); setNote(''); setTicked([]); void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['live', liveId] }); void qc.invalidateQueries({ queryKey: ['live-teams', liveId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return null
  const { plan } = data, part = plan.parts.find((p) => p.id === data.running?.partId), waiting = data.running?.waits.find((w) => !w.to)
  const name = (p: PlanPart) => p.title || pick(PART_LABEL[p.type][0], PART_LABEL[p.type][1])
  const start = (p: PlanPart) => { if (p.safety && plan.safety.length) setAsk({ kind: 'SAFETY', part: p }); else act.mutate({ action: 'START', partId: p.id, safetyOk: p.safety }) }
  const done = data.logs.filter((l) => l.status !== 'ADDED').length
  return (
    <>
      {!!data.leftOver.length && (
        <div className="space-y-1 rounded-2xl border border-violet-200 bg-violet-50 p-3 text-sm text-violet-900">
          <p className="font-semibold">⏭ {L('First thing today: finish from last session', 'أول حاجة النهارده: نكمّل من الحصة اللي فاتت')}</p>
          {data.leftOver.map((t) => <p key={t.id}>{t.names}</p>)}
          <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: 'SEEN_LEFT' })}>{L('Done with it', 'خلّصناها')}</Button>
        </div>
      )}
      {last && !data.logs.length && (
        <div className="space-y-1 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-950" data-testid="plan-last">
          <p className="font-semibold">🧷 {L(`Last session (${last.by}, ${last.date.split('-').reverse().join('/')})`, `الحصة اللي فاتت (${last.by}، ${last.date.split('-').reverse().join('/')})`)}</p>
          {!!last.left.length && <p>{L('Not done:', 'اللي ماتعملش:')} {last.left.map((x) => { const why = x.reason ? SKIP_REASONS[x.reason as keyof typeof SKIP_REASONS] : null; return pick(x.titleEn, x.title) + (why ? ` (${pick(why[0], why[1])})` : '') }).join(L(', ', '، '))}</p>}
          {last.note && <p className="whitespace-pre-wrap">💬 {last.note}</p>}
        </div>
      )}
      <div className={box}>
        <div className="flex items-center justify-between text-xs text-slate-500"><span>🧭 {L('Lesson plan', 'خطة الحصة')}</span><span>{done} / {plan.parts.length}</span></div>
        <div className="flex gap-1">{plan.parts.map((p) => { const l = data.logs.find((x) => x.partId === p.id); return <span key={p.id} title={name(p)} className={`h-1.5 flex-1 rounded-full ${l?.status === 'RUNNING' ? 'bg-indigo-600' : l?.status === 'DONE' ? 'bg-emerald-500' : l?.status === 'SKIPPED' ? 'bg-slate-400' : 'bg-slate-200'}`} /> })}</div>
        {part && data.running ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <p className="text-base font-bold text-slate-900">{PART_LABEL[part.type][2]} {name(part)} <span className="text-xs font-normal text-slate-500">{pick(...NEED_LABEL[part.need])}</span></p>
              <span className="shrink-0 rounded-full bg-slate-100 px-3 py-1 text-slate-600">{waiting ? '⏸ ' : ''}{spentMinutes(data.running)}′ / {part.minutes}′</span>
            </div>
            {part.teacher && <p className="whitespace-pre-wrap text-slate-800">{part.teacher}</p>}
            {part.student && <p className="whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-slate-700">👧 {part.student}</p>}
            {data.marks.filter((m) => part.markKeys?.includes(m.key)).map((m) => <p key={m.key} className="rounded-xl bg-emerald-50 p-2 text-emerald-900" data-testid="plan-mark">✅ {L('Look for:', 'خد بالك من:')} {pick(m.en, m.ar)}</p>)}
            {part.script && <details className="rounded-xl bg-amber-50 p-2 text-amber-900"><summary className="min-h-8 cursor-pointer font-semibold">{L('Say it like this', 'قولها كده')}</summary><p className="mt-1 whitespace-pre-wrap">{part.script}</p></details>}
            {part.mistakes && <details className="rounded-xl bg-slate-50 p-2 text-slate-700"><summary className="min-h-8 cursor-pointer font-semibold">{L('Common mistakes', 'أخطاء بتتكرر')}</summary><p className="mt-1 whitespace-pre-wrap">{part.mistakes}</p></details>}
          </>
        ) : <p className="text-slate-600">{data.logs.length ? L('No part is running.', 'مفيش جزء شغال.') : L('Start the first part when you are ready.', 'ابدأ أول جزء لما تكون جاهز.')}</p>}
        {data.next ? <Button size="lg" className="h-auto min-h-14 w-full whitespace-normal" disabled={act.isPending} onClick={() => start(data.next!)}>{data.running ? L('Next part:', 'الجزء اللي بعده:') : L('Start:', 'ابدأ:')} {PART_LABEL[data.next.type][2]} {name(data.next)} ({data.next.minutes}′)</Button>
          : data.running ? <Button size="lg" className="min-h-12 w-full" disabled={act.isPending} onClick={() => act.mutate({ action: 'DONE' })}>{L('This part is finished', 'الجزء ده خلص')}</Button> : <p className="font-semibold text-emerald-700">✓ {L('All the parts are done', 'كل الأجزاء خلصت')}</p>}
        <div className="grid grid-cols-2 gap-2">
          {part && (waiting ? <Button variant="outline" className="min-h-11" disabled={act.isPending} onClick={() => act.mutate({ action: 'RESUME' })}>▶ {L('Carry on', 'كمّل')}</Button> : <Button variant="outline" className="min-h-11" onClick={() => setAsk({ kind: 'WAIT' })}>⏸ {L('Wait', 'استنّى')}</Button>)}
          {part && part.need !== 'MUST' && <Button variant="outline" className="min-h-11" onClick={() => setAsk({ kind: 'SKIP', part })}>{L('Skip this part', 'تخطّي الجزء ده')}</Button>}
          <Button variant="outline" className="min-h-11" onClick={() => setAsk({ kind: 'ADD' })}>+ {L('I added something', 'ضفت حاجة')}</Button>
          {!!data.left.length && <Button variant="outline" className="min-h-11" onClick={() => setHelp(!help)}>{L('Help me catch up', 'ساعدني ألحق')}</Button>}
        </div>
        {help && (
          <div className="space-y-1.5 rounded-xl bg-slate-50 p-2">
            <p className="text-xs text-slate-600">{data.catchUp.length ? L('These can go first, in this order:', 'دول ممكن يتأجلوا الأول، بالترتيب ده:') : L('Everything left is a must. Shorten the explaining and keep the hands work.', 'كل اللي فاضل «لازم». قصّر الشرح وسيب العملي.')}</p>
            {data.catchUp.map((id) => plan.parts.find((p) => p.id === id)!).filter(Boolean).map((p) => <div key={p.id} className="flex items-center gap-2"><span className="flex-1">{PART_LABEL[p.type][2]} {name(p)} · {p.minutes}′</span><Button size="sm" variant="outline" onClick={() => (p.need === 'OPTIONAL' ? act.mutate({ action: 'SKIP', partId: p.id, reason: 'TIME' }) : setAsk({ kind: 'SKIP', part: p }))}>{L('Skip', 'تخطّي')}</Button></div>)}
          </div>
        )}
        {ask && (
          <div className="space-y-2 rounded-xl border border-indigo-200 bg-indigo-50 p-2">
            {ask.kind === 'SAFETY' && <>
              <p className="font-semibold text-indigo-900">🦺 {L('Before we start', 'قبل ما نبدأ')}</p>
              {plan.safety.map((s) => <label key={s} className="flex min-h-10 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={ticked.includes(s)} onChange={() => setTicked(ticked.includes(s) ? ticked.filter((x) => x !== s) : [...ticked, s])} />{s}</label>)}
              <Button className="w-full" disabled={act.isPending || ticked.length < plan.safety.length} onClick={() => act.mutate({ action: 'START', partId: ask.part!.id, safetyOk: true })}>{L('Everything is safe — start', 'كله أمان — ابدأ')}</Button>
            </>}
            {(ask.kind === 'SKIP' || ask.kind === 'WAIT') && <>
              <p className="font-semibold text-indigo-900">{ask.kind === 'SKIP' ? L('Why skip it?', 'ليه نتخطاه؟') : L('What are we waiting for?', 'مستنيين إيه؟')}</p>
              <input className="h-10 w-full rounded-md border border-slate-200 bg-white px-2" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('A word more (needed for «other»)', 'كلمة زيادة (لازمة مع «حاجة تانية»)')} />
              <div className="flex flex-wrap gap-1.5">{Object.entries(ask.kind === 'SKIP' ? SKIP_REASONS : WAIT_REASONS).map(([k, v]) => <Button key={k} size="sm" variant="outline" className="min-h-10 bg-white" disabled={act.isPending} onClick={() => act.mutate({ action: ask.kind, reason: k, note, partId: ask.part?.id })}>{pick(v[0], v[1])}</Button>)}</div>
            </>}
            {ask.kind === 'ADD' && <>
              <p className="font-semibold text-indigo-900">{L('What did you add?', 'ضفت إيه؟')}</p>
              <input className="h-10 w-full rounded-md border border-slate-200 bg-white px-2" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} placeholder={L('For example: a small race between the robots', 'مثلًا: سباق صغير بين الروبوتات')} />
              <Button size="sm" disabled={act.isPending || !note.trim()} onClick={() => act.mutate({ action: 'ADD', title: note })}>{L('Save', 'احفظ')}</Button>
            </>}
            <button type="button" className="min-h-9 text-xs text-slate-600" onClick={() => { setAsk(null); setNote(''); setTicked([]) }}>{L('Cancel', 'إلغاء')}</button>
          </div>
        )}
        {!!groupId && !!kids.length && nova?.on && (
          <details className="text-slate-700" data-testid="plan-star"><summary className="min-h-11 cursor-pointer py-2 font-semibold">⭐ {L('Star of the session', 'نجم الحصة')}</summary>
            {kids.map((k) => <div key={k.studentId} className="flex items-center gap-2 border-t border-slate-100 py-1.5"><span className="min-w-0 flex-1 truncate">{k.name}</span><StarButtons groupId={groupId} day={cairoToday()} studentId={k.studentId} /></div>)}
          </details>
        )}
        <details className="text-slate-700"><summary className="min-h-8 cursor-pointer text-xs text-slate-500">{L('All the parts', 'كل الأجزاء')}</summary>
          {plan.parts.map((p) => { const l = data.logs.find((x) => x.partId === p.id); return <div key={p.id} className="flex items-center gap-2 border-t border-slate-100 py-1.5"><span className="flex-1">{l?.status === 'DONE' ? '✓' : l?.status === 'SKIPPED' ? '↷' : l ? '▶' : '○'} {name(p)}</span><span className="text-xs text-slate-500">{l && l.status !== 'SKIPPED' ? `${l.spent}′ / ` : ''}{p.minutes}′</span>{!l && <Button size="sm" variant="ghost" disabled={act.isPending} onClick={() => start(p)}>{L('Start', 'ابدأ')}</Button>}</div> })}
        </details>
      </div>
      {(data.logs.some((l) => isTeamPart(l.type)) || (part && isTeamPart(part.type))) && <TeamBoard liveId={liveId} />}
    </>
  )
}
