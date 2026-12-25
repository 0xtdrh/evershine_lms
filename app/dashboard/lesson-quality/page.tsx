'use client'

/**
 * 3-أ (S196 S197 S198 S199 S214) — the quality of the sessions: did each live lesson follow its plan, the same session across
 * branches and instructors, faults teams hit most, what instructors added, sessions taught without the live screen, settings.
 * An instructor sees his own sessions only (a setting) and never a comparison.
 */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ListChecks } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { KeyNumbers } from '@/components/ui/key-numbers'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { NEED_LABEL, PART_LABEL, PROGRAM_LABEL, SKIP_REASONS, WAIT_REASONS, type LiveReport, type QualitySettings } from '@/lib/lesson-plan/rules'
import { STATUS_LABEL, type TeamStatus } from '@/lib/lesson-plan/team-rules'

interface Row { id: string; group: string; place: string; lesson: string; by: string; at: string; pct: number; colour: 'GREEN' | 'YELLOW' | 'RED'; missedMust: string[]; skipped: number; practice: LiveReport['practice']; feedback: number | null; watched: number }
interface Board {
  own: boolean; canWatch: boolean; canDecide: boolean; rows: Row[]; numbers: { sessions: number; pct: number | null; red: number; noPlan: number }; settings?: QualitySettings
  bySession: { id: string; lesson: string; n: number; pct: number | null; happy: number | null; slow: { title: string; planned: number; spent: number | null; missed: number }[]; people: { name: string; n: number; pct: number | null }[]; places: { name: string; n: number; pct: number | null }[] }[]
  waits: { place: string; reason: string; minutes: number; n: number }[]; faults: { sessionId: string; reason: string; n: number; lesson: string }[]
  additions: { id: string; title: string; note: string | null; lesson: string; by: string }[]; noPlan: { id: string; group: string; lesson: string; date: string }[]; live: { id: string; group: string; place: string; at: string }[]
}
interface One { id: string; group: string; place: string; lesson: string; by: string; at: string; report: LiveReport | null; feedback: number | null; feedbackNote: string | null; looks: { by: string; explain: number | null; manage: number | null; follow: number | null; practice: number | null; note: string | null }[]; teams: { number: number; names: string[]; status: TeamStatus; point: number; stars: number | null; later: string | null }[] }

const COLOUR = { GREEN: 'bg-emerald-100 text-emerald-800', YELLOW: 'bg-amber-100 text-amber-800', RED: 'bg-rose-100 text-rose-800' }
const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
const word = (m: Record<string, readonly [string, string] | string[]>, k: string | null) => (k && k in m && Array.isArray(m[k]) ? L(m[k][0], m[k][1]) : k ?? '')
const card = 'rounded-2xl border border-slate-200 bg-white p-3 text-sm'

export default function LessonQualityPage() {
  useI18n()
  const [urlTab, setTab] = useUrlTab()
  const [days, setDays] = useState(30)
  const [live, setLive] = useState<string | null>(() => (typeof window === 'undefined' ? null : new URLSearchParams(window.location.search).get('live')))
  const qc = useQueryClient(), key = ['lesson-quality', days]
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Board>(`/api/lesson-quality?days=${days}`) })
  const decide = useMutation({ mutationFn: (v: Record<string, unknown>) => fetchApi<{ added?: boolean }>('/api/lesson-quality', { method: 'POST', body: JSON.stringify(v) }), onSuccess: (r, v) => { if ('keep' in v) notify.success(!v.keep ? L('Left out', 'اتسابت') : r.added ? L('Added to the draft of the level', 'اتضافت لمسودة المستوى') : L('Kept. No draft is open: write it in the next version', 'اتقبلت. مفيش مسودة مفتوحة: اكتبها في النسخة الجاية')); void qc.invalidateQueries({ queryKey: ['lesson-quality'] }); void qc.invalidateQueries({ queryKey: ['today'] }) }, onError: (e: Error) => notify.error(e.message) })
  if (isLoading) return <PageSkeleton variant="list" rows={5} />
  if (error || !data) return <p className="p-4 text-sm text-rose-600">{(error as Error)?.message}</p>
  const tabs: [string, string, number?][] = [['sessions', L('Sessions', 'الحصص')], ...(data.own ? [] : [['compare', L('Compare', 'مقارنة')], ['faults', L('Faults', 'الأعطال')], ['additions', L('Added in class', 'إضافات المدربين'), data.additions.length]] as [string, string, number?][]), ['noplan', L('Without the plan', 'من غير خطة'), data.noPlan.length], ...(data.settings ? [['settings', L('Settings', 'الإعدادات')]] as [string, string][] : [])]
  const tab = tabs.some((t) => t[0] === urlTab) ? urlTab! : 'sessions'
  return (
    <PageFrame width="max-w-5xl">
      <PageHeader icon={ListChecks} title={L('Lesson quality', 'جودة الحصص')} help={data.own ? L('Your sessions and how they followed their plan. Only you and your managers see this.', 'حصصك ومشيت على خطتها إزاي. إنت ومديرينك بس اللي بتشوفوها.') : L('Did the live lessons follow their plan?', 'الحصص المباشرة مشيت على خطتها؟')}>
        <select aria-label={L('Period', 'المدة')} className="h-10 rounded-md border border-slate-200 bg-white px-2 text-sm" value={days} onChange={(e) => setDays(Number(e.target.value))}>{[7, 30, 90, 365].map((n) => <option key={n} value={n}>{L(`Last ${n} days`, `آخر ${n} يوم`)}</option>)}</select>
      </PageHeader>
      <KeyNumbers items={[{ key: 's', label: L('Sessions with a plan', 'حصص بخطة'), value: data.numbers.sessions }, { key: 'p', label: L('Followed the plan', 'مشيت على الخطة'), value: data.numbers.pct === null ? '—' : `${data.numbers.pct}%` }, { key: 'r', label: L('A must part missed', 'جزء «لازم» فات'), value: data.numbers.red, tone: data.numbers.red ? 'bad' : 'neutral' }, { key: 'n', label: L('Without the plan', 'من غير خطة'), value: data.numbers.noPlan, tone: data.numbers.noPlan ? 'wait' : 'neutral' }]} />
      {!!data.live.length && <div className={`${card} space-y-2 border-indigo-200 bg-indigo-50`}><p className="font-semibold text-indigo-900">🔴 {L('Running now', 'شغالة دلوقتي')}</p>{data.live.map((l) => <div key={l.id} className="flex items-center gap-2"><span className="flex-1">{l.group} · {l.place}</span><Link href={`/dashboard/live/${l.id}/watch`} className="inline-flex min-h-10 items-center rounded-full bg-indigo-600 px-4 font-semibold text-white">{L('Watch', 'اتفرج')}</Link></div>)}</div>}
      <div className="flex gap-1.5 overflow-x-auto pb-1">{tabs.map(([k, t, n]) => <button key={k} type="button" onClick={() => setTab(k)} className={`min-h-10 shrink-0 rounded-full px-4 text-sm ${tab === k ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{t}{n ? ` (${n})` : ''}</button>)}</div>

      {live && <OneReport id={live} onClose={() => setLive(null)} />}
      {tab === 'sessions' && <div className="space-y-2">
        {!data.rows.length && <p className="py-8 text-center text-sm text-slate-500">{L('No live lesson with a plan yet. A plan is written in the curriculum, then the instructor starts the live lesson.', 'لسه مفيش حصة مباشرة بخطة. الخطة بتتكتب في المنهج، والمدرب يبدأ الحصة المباشرة.')}</p>}
        {data.rows.map((r) => <button key={r.id} type="button" onClick={() => { setLive(r.id); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className={`${card} block w-full text-start hover:border-indigo-300`}>
          <div className="flex items-center gap-2"><b className="min-w-0 flex-1 truncate text-slate-900">{r.group}</b><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${COLOUR[r.colour]}`}>{r.pct}%</span></div>
          <p className="text-xs text-slate-500">{r.lesson} · {r.by} · {r.place} · {when(r.at)}</p>
          {!!r.missedMust.length && <p className="mt-1 text-xs text-rose-700">{L('Not taught:', 'ماتعملش:')} {r.missedMust.join('، ')}</p>}
          {r.practice.low && <p className="mt-1 text-xs text-amber-700">{L(`Hands work ${r.practice.spent} min of ${r.practice.min}`, `العملي ${r.practice.spent} دقيقة من ${r.practice.min}`)}</p>}
        </button>)}
      </div>}
      {tab === 'compare' && <div className="space-y-2">
        <p className="text-xs text-slate-500">{L('The same session of the curriculum. Few sessions = not a judgement yet.', 'نفس حصة المنهج. لو العدد قليل يبقى لسه مش حكم.')}</p>
        {data.bySession.map((s) => <div key={s.id} className={`${card} space-y-2`}>
          <div className="flex items-center gap-2"><b className="flex-1 text-slate-900">{s.lesson}</b><span>{s.pct}% · {L(`${s.n} times`, `${s.n} مرات`)}{s.happy !== null ? ` · 😀 ${s.happy}%` : ''}</span></div>
          <div className="grid gap-2 sm:grid-cols-2">{([[L('Instructors', 'المدربين'), s.people], [L('Places', 'الأماكن'), s.places]] as const).map(([t, list]) => <div key={t} className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{t}</p>{list.map((p) => <p key={p.name} className="flex justify-between"><span>{p.name}</span><span>{p.pct}% ({p.n})</span></p>)}</div>)}</div>
          {!!s.slow.length && <p className="text-xs text-amber-800">{L('Look at the plan:', 'راجع الخطة:')} {s.slow.map((p) => `${p.title} (${p.spent ?? '—'}′ / ${p.planned}′${p.missed ? L(`, missed ${p.missed}`, `، فات ${p.missed}`) : ''})`).join(' · ')}</p>}
        </div>)}
        {!!data.waits.length && <div className={card}><p className="mb-1 font-semibold">⏸ {L('What the sessions wait for', 'الحصص بتستنى إيه')}</p>{data.waits.map((w, i) => <p key={i} className="flex justify-between"><span>{w.place} — {word(WAIT_REASONS, w.reason)}</span><span>{Math.round(w.minutes)}′ ({w.n})</span></p>)}</div>}
      </div>}
      {tab === 'faults' && <div className={card}>{!data.faults.length && <p className="py-6 text-center text-slate-500">{L('No faults recorded.', 'مفيش أعطال مسجلة.')}</p>}{data.faults.map((f, i) => <p key={i} className="flex justify-between gap-2 border-b border-slate-100 py-2 last:border-0"><span>{f.reason}<span className="block text-xs text-slate-500">{f.lesson}</span></span><b>{f.n}</b></p>)}</div>}
      {tab === 'additions' && <div className="space-y-2">{!data.additions.length && <p className="py-6 text-center text-sm text-slate-500">{L('Nothing waits for you.', 'مفيش حاجة مستنياك.')}</p>}{data.additions.map((a) => <div key={a.id} className={`${card} space-y-2`}><p className="font-semibold">{a.title}</p>{a.note && <p>{a.note}</p>}<p className="text-xs text-slate-500">{a.lesson} · {a.by}</p>{data.canDecide && <div className="flex gap-2"><Button size="sm" disabled={decide.isPending} onClick={() => decide.mutate({ addition: a.id, keep: true })}>{L('Keep it in the plan', 'ضيفها للخطة')}</Button><Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ addition: a.id, keep: false })}>{L('No', 'لأ')}</Button></div>}</div>)}</div>}
      {tab === 'noplan' && <div className="space-y-2">
        <p className="text-xs text-slate-500">{L('Attendance was saved for a session that has a plan, but nobody followed the plan on the live screen.', 'الحضور اتسجل لحصة ليها خطة، بس محدش مشي على الخطة من الحصة المباشرة.')}</p>
        {!!data.noPlan.length && !data.own && <Button size="sm" variant="outline" disabled={decide.isPending} onClick={() => decide.mutate({ noPlanSeen: true })}>{L('I followed it up', 'تابعت الموضوع')}</Button>}
        {!data.noPlan.length && <p className="py-6 text-center text-sm text-slate-500">{L('All good.', 'كله تمام.')}</p>}
        {data.noPlan.map((n) => <div key={n.id} className={card}><b>{n.group}</b><p className="text-xs text-slate-500">{n.lesson} · {n.date}</p></div>)}
      </div>}
      {tab === 'settings' && data.settings && <Settings value={data.settings} onSaved={() => void qc.invalidateQueries({ queryKey: ['lesson-quality'] })} />}
    </PageFrame>
  )
}

function OneReport({ id, onClose }: { id: string; onClose: () => void }) {
  const { pick } = useI18n()
  const { data: d, error } = useQuery({ queryKey: ['lesson-quality-one', id], queryFn: () => fetchApi<One>(`/api/lesson-quality/${id}`), retry: false })
  if (error) return <p className="text-sm text-rose-600">{(error as Error).message}</p>
  if (!d) return <PageSkeleton variant="list" rows={2} />
  const r = d.report
  return (
    <div className={`${card} space-y-3 border-indigo-200`}>
      <div className="flex items-start gap-2"><div className="flex-1"><b className="text-base text-slate-900">{d.group}</b><p className="text-xs text-slate-500">{d.lesson} · {d.by} · {d.place} · {when(d.at)}</p></div><Button size="sm" variant="ghost" onClick={onClose}>{L('Close', 'اقفل')}</Button></div>
      {!r ? <p>{L('The report is ready when the live lesson ends.', 'التقرير بيجهز لما الحصة المباشرة تخلص.')}</p> : <>
        <p><span className={`rounded-full px-3 py-1 font-semibold ${COLOUR[r.colour]}`}>{r.pct}%</span> <span className="text-slate-600">{L(`Hands work ${r.practice.spent} of ${r.practice.planned} planned minutes`, `العملي ${r.practice.spent} دقيقة من ${r.practice.planned} في الخطة`)}</span></p>
        <div>{r.parts.map((p, i) => <div key={i} className="flex items-center gap-2 border-t border-slate-100 py-1.5"><span>{p.status === 'DONE' ? '✓' : p.status === 'SKIPPED' ? '↷' : '○'}</span><span className="min-w-0 flex-1">{PART_LABEL[p.type as 'BUILD']?.[2]} {p.title}<span className="text-xs text-slate-500"> · {pick(...NEED_LABEL[p.need as 'MUST'])}{p.reason ? ` · ${word(SKIP_REASONS, p.reason)}` : ''}</span></span><span className="text-xs text-slate-500">{p.spent ?? '—'}′ / {p.planned}′</span></div>)}</div>
        {!!r.waits.length && <p>⏸ {r.waits.map((w) => `${word(WAIT_REASONS, w.reason)} ${w.minutes}′`).join(' · ')}</p>}
        {!!r.added.length && <p>+ {r.added.map((a) => a.title).join(' · ')}</p>}
      </>}
      {!!d.teams.length && <div className="space-y-1"><p className="font-semibold">🛠️ {L('Teams', 'الفرق')}</p>{d.teams.map((t) => <p key={t.number} className="flex justify-between gap-2"><span>{t.number}. {t.names.join('، ')}</span><span>{pick(STATUS_LABEL[t.status][0], STATUS_LABEL[t.status][1])}{t.stars !== null ? ` · ⭐ ${t.stars}%` : ''}</span></p>)}</div>}
      {d.looks.map((o, i) => <div key={i} className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{L('Watched by', 'اتفرج عليها')} {o.by}</p><p>{[[L('Explaining', 'الشرح'), o.explain], [L('Running the class', 'إدارة الحصة'), o.manage], [L('Following the plan', 'المشي على الخطة'), o.follow], [L('Practical work', 'العملي'), o.practice]].filter((x) => x[1]).map((x) => `${x[0]} ${x[1]}/5`).join(' · ')}</p>{o.note && <p>{o.note}</p>}</div>)}
      {d.feedbackNote && <p className="rounded-xl bg-slate-50 p-2">«{d.feedbackNote}»</p>}
    </div>
  )
}

function Settings({ value, onSaved }: { value: QualitySettings; onSaved: () => void }) {
  const { pick } = useI18n()
  const [v, setV] = useState(value)
  const save = useMutation({ mutationFn: () => fetchApi('/api/lesson-quality', { method: 'PUT', body: JSON.stringify(v) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  const sw = (k: 'liveRequired' | 'teacherSees' | 'parentsSeePhotos', t: string, h: string) => <label key={k} className="flex min-h-12 items-start gap-3"><input type="checkbox" className="mt-1 h-5 w-5" checked={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.checked })} /><span><b>{t}</b><span className="block text-xs text-slate-500">{h}</span></span></label>
  return (
    <div className={`${card} space-y-3`}>
      {sw('liveRequired', L('A session with a plan is taught from the live screen', 'الحصة اللي ليها خطة تتعمل من الحصة المباشرة'), L('If not, it shows under «Without the plan» and the branch manager is told in his daily tasks.', 'لو ماحصلش، بتظهر في «من غير خطة» ومدير الفرع يشوفها في شغل النهارده.'))}
      {sw('teacherSees', L('The instructor sees the report of his own sessions', 'المدرب يشوف تقرير حصصه هو'), L('Never compared with other instructors.', 'من غير أي مقارنة بمدربين تانيين.'))}
      {sw('parentsSeePhotos', L('Families see the pictures of the work', 'الأهل يشوفوا صور الشغل'), L('Hands and project only, after the instructor accepts each picture.', 'الإيد والمشروع بس، وبعد ما المدرب يقبل كل صورة.'))}
      <div className="space-y-2"><p className="font-semibold">{L('The least practical work in a session (%)', 'أقل وقت عملي في الحصة (%)')}</p><div className="grid grid-cols-2 gap-2 sm:grid-cols-5">{(Object.keys(v.minPractice) as (keyof QualitySettings['minPractice'])[]).map((k) => <label key={k} className="space-y-1 text-xs text-slate-600"><span>{k === 'OTHER' ? L('Others', 'الباقي') : pick(...PROGRAM_LABEL[k])}</span><Input type="number" min={0} max={100} value={v.minPractice[k]} onChange={(e) => setV({ ...v, minPractice: { ...v.minPractice, [k]: Math.min(100, Math.max(0, Math.round(Number(e.target.value)) || 0)) } })} /></label>)}</div></div>
      <label className="block space-y-1 text-sm"><span>{L('Preparation must be done this many hours before the session', 'التجهيز يخلص قبل الحصة بكام ساعة')}</span><Input type="number" min={1} max={24} className="w-24" value={v.prepHours} onChange={(e) => setV({ ...v, prepHours: Math.min(24, Math.max(1, Math.round(Number(e.target.value)) || 1)) })} /></label>
      <Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
    </div>
  )
}
