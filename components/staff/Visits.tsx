'use client'

/** S2686: quality visits — who is due, plan one, write what was seen. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay, cairoToday } from '@/lib/dates/cairo'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { DateInput } from '@/components/ui/date-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { Field, selectClass, send } from '@/components/payroll/shared'
import { POINTS, type Marks } from '@/lib/quality/rules'
import type { visitsBoard } from '@/lib/quality/engine'

type Board = Awaited<ReturnType<typeof visitsBoard>>
const box = 'rounded-2xl border border-slate-200 bg-white p-4 text-sm'
export function Visits() {
  const ar = useI18n().locale === 'ar', day = (d: string) => (ar ? arDay(d) : d)
  const qc = useQueryClient(), { can } = useMyPermissions()
  const { data, isError, refetch } = useQuery({ queryKey: ['quality-visits'], queryFn: () => fetchApi<Board>('/api/quality-visits') })
  const [plan, setPlan] = useState<string | null>(null), [write, setWrite] = useState<string | null>(null)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['quality-visits'] }) }
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return <Skeleton className="h-40 w-full rounded-2xl" />
  const nameOf = (id: string) => data.teachers.find((t) => t.id === id)
  const waiting = data.visits.filter((v) => v.status === 'PLANNED'), done = data.visits.filter((v) => v.status === 'DONE')
  return (
    <div className="space-y-3" data-testid="visits">
      {waiting.length > 0 && <section className={box}><h2 className="mb-1 font-bold text-slate-900">{L('Planned visits', 'زيارات جاية')}</h2><ul className="divide-y divide-slate-100">{waiting.map((v) => (
        <li key={v.id} className="py-2"><div className="flex flex-wrap items-center justify-between gap-2"><span className="text-slate-800"><b>{nameOf(v.teacherId)?.name}</b> · {day(v.day)}{v.groupId ? ` · ${nameOf(v.teacherId)?.groups.find((g) => g.id === v.groupId)?.label ?? ''}` : ''} · {v.by}</span>
          {v.mine && write !== v.id && <span className="flex gap-2">{v.day <= data.today && <Button className="h-11" onClick={() => setWrite(v.id)}>{L('Write what you saw', 'اكتب شفت إيه')}</Button>}<Button variant="ghost" className="h-11" onClick={async () => { if (await send(`/api/quality-visits/${v.id}`, 'DELETE')) refresh() }}>{L('Drop it', 'الغيها')}</Button></span>}</div>
          {write === v.id && <Write id={v.id} done={(ok) => { setWrite(null); if (ok) refresh() }} />}</li>))}</ul></section>}
      <section className={box}><div className="mb-1 flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold text-slate-900">{L('Instructors', 'المدربين')}</h2>
        {can('education_stats', 'update') && <label className="flex items-center gap-2 text-xs text-slate-600">{L('Remind me to visit everyone every', 'فكّرني أزور كل مدرب كل')}<select className="h-11 rounded-md border border-slate-200 bg-white px-2 text-sm" value={data.settings.everyMonths} onChange={async (e) => { if (await send('/api/quality-visits', 'PUT', { everyMonths: Number(e.target.value) })) refresh() }}>{[0, 1, 2, 3, 6, 12].map((n) => <option key={n} value={n}>{n ? L(`${n} months`, n === 1 ? 'شهر' : n === 2 ? 'شهرين' : n < 11 ? `${n} شهور` : `${n} شهر`) : L('no reminder', 'من غير تذكير')}</option>)}</select></label>}</div>
        {!data.teachers.length && <p className="text-slate-600">{L('No instructors in your places.', 'مفيش مدربين في أماكنك.')}</p>}
        <ul className="divide-y divide-slate-100">{data.teachers.map((t) => (
          <li key={t.id} className="py-2"><div className="flex flex-wrap items-center justify-between gap-2"><span><b className="text-slate-900">{t.name}</b> <span className="text-xs text-slate-600">{t.last ? `${day(t.last.day)} · ${t.last.score}/5` : L('no visit yet', 'مفيش زيارة لسه')}</span></span>
            <span className="flex items-center gap-2">{t.due && !t.planned && <StatusPill tone="wait">{L('Due', 'ميعادها جه')}</StatusPill>}{t.planned && <StatusPill tone="new">{L('Planned', 'متحددة')}</StatusPill>}{!t.me && plan !== t.id && <Button variant="outline" className="h-11 bg-white" onClick={() => setPlan(t.id)}>{L('Plan a visit', 'حدد زيارة')}</Button>}</span></div>
            {plan === t.id && <Plan t={t} done={(ok) => { setPlan(null); if (ok) refresh() }} />}</li>))}</ul></section>
      {done.length > 0 && <section className={box}><h2 className="mb-1 font-bold text-slate-900">{L('Written visits', 'زيارات اتكتبت')}</h2><ul className="divide-y divide-slate-100">{done.map((v) => <li key={v.id} className="py-2"><p className="flex flex-wrap items-center gap-2"><b>{nameOf(v.teacherId)?.name}</b><span className="text-slate-600">{day(v.day)} · {v.by}</span><StatusPill tone={(v.score ?? 0) >= 4 ? 'good' : (v.score ?? 0) >= 3 ? 'wait' : 'bad'}>{v.score}/5</StatusPill>{!v.shared && <span className="text-xs text-slate-500">{L('the instructor does not see it', 'المدرب مش شايفها')}</span>}</p>{v.good && <p className="text-slate-700">{L('Good', 'حلو')}: {v.good}</p>}{v.improve && <p className="text-slate-700">{L('To improve', 'يتحسن')}: {v.improve}</p>}</li>)}</ul></section>}
    </div>
  )
}
function Plan({ t, done }: { t: Board['teachers'][number]; done: (ok: boolean) => void }) {
  const [day, setDay] = useState(cairoToday()), [group, setGroup] = useState(t.groups[0]?.id ?? '')
  return <div className="mt-2 grid gap-3 rounded-xl bg-slate-50 p-3 sm:grid-cols-3"><Field label={L('Day', 'اليوم')}><DateInput value={day} min={cairoToday()} onChange={(e) => setDay(e.target.value)} /></Field><Field label={L('Group', 'الجروب')}><select className={selectClass} value={group} onChange={(e) => setGroup(e.target.value)}><option value="">{L('Any', 'أي جروب')}</option>{t.groups.map((g) => <option key={g.id} value={g.id}>{g.label}</option>)}</select></Field>
    <div className="flex items-end gap-2"><Button className="h-11" disabled={!day} onClick={async () => { if (await send('/api/quality-visits', 'POST', { teacherId: t.id, classSectionId: group || null, day })) done(true) }}>{L('Save', 'احفظ')}</Button><Button variant="ghost" className="h-11" onClick={() => done(false)}>{L('Cancel', 'إلغاء')}</Button></div>
    <p className="text-xs text-slate-600 sm:col-span-3">{L('The instructor is not told before the visit.', 'المدرب مش بيتقال له قبل الزيارة.')}</p></div>
}
function Write({ id, done }: { id: string; done: (ok: boolean) => void }) {
  const [marks, setMarks] = useState<Partial<Marks>>({}), [v, setV] = useState({ good: '', improve: '', share: true, taskBy: '' })
  return (
    <div className="mt-2 space-y-3 rounded-xl bg-slate-50 p-3">
      <ul className="space-y-2">{POINTS.map((p) => <li key={p.key} className="flex flex-wrap items-center justify-between gap-2"><span className="text-slate-800">{L(p.en, p.ar)}</span><span className="flex gap-1" role="radiogroup" aria-label={L(p.en, p.ar)}>{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" role="radio" aria-checked={marks[p.key] === n} onClick={() => setMarks({ ...marks, [p.key]: n })} className={`h-11 w-11 rounded-xl border font-semibold ${marks[p.key] === n ? 'border-sky-600 bg-sky-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`}>{n}</button>)}</span></li>)}</ul>
      <Field label={L('What was good', 'إيه اللي كان حلو')}><Textarea className="bg-white" rows={2} value={v.good} onChange={(e) => setV({ ...v, good: e.target.value })} /></Field>
      <Field label={L('What to improve', 'إيه اللي يتحسن')}><Textarea className="bg-white" rows={2} value={v.improve} onChange={(e) => setV({ ...v, improve: e.target.value })} /></Field>
      <label className="flex min-h-11 items-center gap-2 text-slate-800"><input type="checkbox" className="h-5 w-5" checked={v.share} onChange={(e) => setV({ ...v, share: e.target.checked })} />{L('The instructor reads it', 'المدرب يقراها')}</label>
      {v.share && v.improve.trim() && <Field label={L('Make «to improve» a task for him, due (optional)', 'خلّي «يتحسن» مهمة عليه لحد يوم (اختياري)')}><DateInput value={v.taskBy} min={cairoToday()} onChange={(e) => setV({ ...v, taskBy: e.target.value })} /></Field>}
      <div className="flex gap-2"><Button className="h-11" disabled={POINTS.some((p) => !marks[p.key])} onClick={async () => { if (await send(`/api/quality-visits/${id}`, 'PATCH', { marks, good: v.good, improve: v.improve, share: v.share, taskBy: v.taskBy || null })) done(true) }}>{L('Save', 'احفظ')}</Button><Button variant="ghost" className="h-11" onClick={() => done(false)}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}
