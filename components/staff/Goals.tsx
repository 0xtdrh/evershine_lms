'use client'

/** S2684: what each job should reach this month, beside where everybody is now. */
import Link from 'next/link'
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { roleName } from '@/lib/admin/permission-labels'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ListEmpty } from '@/components/ui/list-empty'
import { MonthInput } from '@/components/ui/month-input'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { Field, selectClass, send, thisYm } from '@/components/payroll/shared'
import { STAFF_METRICS, TEACHER_METRICS } from '@/lib/team/metrics'
import type { Goals as Table, GoalState } from '@/lib/staff/goals-rules'
import type { goalsBoard } from '@/lib/staff/goals'

type Rows = Awaited<ReturnType<typeof goalsBoard>>
export const GOAL_TONE: Record<GoalState, 'good' | 'wait' | 'bad' | 'off'> = { MET: 'good', NEAR: 'wait', FAR: 'bad', NO_NUMBER: 'off' }
export const goalWord = (s: GoalState) => (s === 'MET' ? L('Reached', 'وصل') : s === 'NEAR' ? L('Close', 'قرّب') : s === 'FAR' ? L('Far', 'بعيد') : L('No number yet', 'مفيش رقم لسه'))
export function GoalLines({ goals }: { goals: Rows[number]['goals'] }) {
  const ar = useI18n().locale === 'ar'
  return <ul className="divide-y divide-slate-100">{goals.map((g) => <li key={g.key} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="text-slate-800">{ar ? g.ar : g.en}</span><span className="flex items-center gap-2"><span><b>{g.value ?? '—'}{g.value !== null ? g.unit : ''}</b> <span className="text-xs text-slate-600">{L('of', 'من')} {g.goal}{g.unit}</span></span><StatusPill tone={GOAL_TONE[g.state]}>{goalWord(g.state)}</StatusPill></span></li>)}</ul>
}
export function Goals() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient(), { can } = useMyPermissions(), [month, setMonth] = useState(thisYm()), [edit, setEdit] = useState(false)
  const { data, isError, refetch } = useQuery({ queryKey: ['staff-goals', month], queryFn: () => fetchApi<{ goals: Table; rows: Rows }>(`/api/staff/goals?month=${month}`) })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return <Skeleton className="h-40 w-full rounded-2xl" />
  const may = can('platform_settings', 'update')
  return (
    <div className="space-y-3" data-testid="goals">
      <div className="flex flex-wrap items-end gap-2"><Field label={L('Month', 'الشهر')}><MonthInput value={month} max={thisYm()} onChange={(v) => v && setMonth(v)} /></Field>{may && !edit && <Button className="h-11" onClick={() => setEdit(true)}>{L('Write the goals', 'اكتب الأهداف')}</Button>}</div>
      {edit && <Edit goals={data.goals} done={(ok) => { setEdit(false); if (ok) void qc.invalidateQueries({ queryKey: ['staff-goals'] }) }} />}
      {!data.rows.length && !edit && <ListEmpty title={L('No goals written yet', 'مفيش أهداف مكتوبة لسه')} hint={L('Example: every instructor keeps 80% attendance; every secretary calls a new customer within 4 hours.', 'مثال: كل مدرب حضور أطفاله 80%، وكل سكرتيرة تكلم العميل الجديد خلال 4 ساعات.')} />}
      <ul className="grid gap-3 lg:grid-cols-2">{data.rows.map((r) => <li key={r.id} className="rounded-2xl border border-slate-200 bg-white p-4 text-sm"><p className="mb-1"><Link href={`/dashboard/staff/${r.id}?tab=work`} className="font-bold text-slate-900">{r.name}</Link> <span className="text-xs text-slate-600">{roleName(r.role, ar)}</span></p><GoalLines goals={r.goals} /></li>)}</ul>
    </div>
  )
}
const JOBS = ['TEACHER', 'SECRETARY', 'BRANCH_MANAGER', 'ACCOUNTANT', 'MARKETING', 'ADMIN']
function Edit({ goals, done }: { goals: Table; done: (ok: boolean) => void }) {
  const ar = useI18n().locale === 'ar'
  const { data: people } = useQuery({ queryKey: ['staff', 'status=ACTIVE'], queryFn: () => fetchApi<{ id: string; name: string; role: string }[]>('/api/staff?status=ACTIVE') })
  const [who, setWho] = useState('TEACHER'), [v, setV] = useState<Table>(goals)
  const role = who.startsWith('U:') ? people?.find((p) => `U:${p.id}` === who)?.role ?? '' : who, metrics = role === 'TEACHER' ? TEACHER_METRICS : STAFF_METRICS
  const put = (key: string, text: string) => { const row = { ...(v[who] ?? {}) }; if (text === '' || !Number.isFinite(Number(text))) delete row[key]; else row[key] = Number(text); const next = { ...v, [who]: row }; if (!Object.keys(row).length) delete next[who]; setV(next) }
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <Field label={L('For', 'لمين')} hint={L('A goal written for one person wins over the goal of his job.', 'الهدف المكتوب لشخص بيكسب هدف الشغلانة.')}><select className={selectClass} value={who} onChange={(e) => setWho(e.target.value)}>{JOBS.map((r) => <option key={r} value={r}>{L('Every', 'كل')} {roleName(r, ar)}</option>)}{(people ?? []).filter((p) => p.role !== 'SUPER_ADMIN').map((p) => <option key={p.id} value={`U:${p.id}`}>{p.name}</option>)}</select></Field>
      <div key={who} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{metrics.map((m) => <Field key={m.key} label={`${ar ? m.ar : m.en}${m.unit ? ` (${m.unit.trim()})` : ''} — ${m.dir === 'HIGH' ? L('at least', 'على الأقل') : L('at most', 'بالكتير')}`}><Input className="h-11" inputMode="decimal" defaultValue={v[who]?.[m.key] ?? ''} onChange={(e) => put(m.key, e.target.value.trim())} /></Field>)}</div>
      <div className="flex gap-2"><Button className="h-11" onClick={async () => { if (await send('/api/staff/goals', 'PUT', v)) done(true) }}>{L('Save', 'احفظ')}</Button><Button variant="ghost" className="h-11" onClick={() => done(false)}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}
