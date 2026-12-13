'use client'

/**
 * Tasks batch 3-b (owner 3/12):
 *  ProjectSuggestions — S162 projects the system suggests (new branch / track / staff member, month end): start or «not now»
 *  ProjectMoney       — S159 a project's budget and the expenses linked to it (finance people link them)
 *  PointsBoard        — S169 points for tasks done on time + the employee of last month
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Input } from '@/components/ui/input'

export function ProjectSuggestions() {
  const qc = useQueryClient()
  const [all, setAll] = useState(false)
  const { data } = useQuery({ queryKey: ['work-suggestions'], queryFn: () => fetchApi<{ key: string; template: string; title: string }[]>('/api/work/suggestions'), retry: false })
  const act = useMutation({
    mutationFn: (v: { key: string; action: 'START' | 'DISMISS' }) => fetchApi('/api/work/suggestions', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: (_r, v) => { if (v.action === 'START') notify.success(L('Project started with its tasks', 'المشروع بدأ بمهامه')); qc.invalidateQueries({ queryKey: ['work-suggestions'] }); qc.invalidateQueries({ queryKey: ['work-projects'] }); qc.invalidateQueries({ queryKey: ['work'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null
  return (
    <section className="space-y-1.5 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm">
      <h2 className="font-bold text-indigo-900">💡 {L('Suggested projects', 'مشاريع مقترحة')}</h2>
      {(all ? data : data.slice(0, 3)).map((s) => (
        <div key={s.key} className="flex flex-wrap items-center gap-2 rounded-xl bg-white p-2">
          <span className="min-w-0 flex-1">{s.title}</span>
          <button type="button" disabled={act.isPending} onClick={() => act.mutate({ key: s.key, action: 'START' })} className="min-h-9 rounded-full bg-indigo-600 px-3 text-xs font-semibold text-white">{L('Start it', 'ابدأه')}</button>
          <button type="button" disabled={act.isPending} onClick={() => act.mutate({ key: s.key, action: 'DISMISS' })} className="min-h-9 rounded-full border border-slate-200 px-3 text-xs">{L('Not now', 'مش دلوقتي')}</button>
        </div>
      ))}
      {!all && data.length > 3 && <button type="button" onClick={() => setAll(true)} className="min-h-9 text-xs font-semibold text-indigo-700">{L(`${data.length - 3} more`, `كمان ${data.length - 3}`)}</button>}
    </section>
  )
}

interface Money { budget: number | null; spent: number; left: number | null; over: boolean; linked: { id: string; title: string; amount: number; date: string }[]; pickable: { id: string; title: string; amount: number; date: string }[]; canLink: boolean; canBudget: boolean }
const egp = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${L('EGP', 'جنيه')}`

export function ProjectMoney({ projectId }: { projectId: string }) {
  const qc = useQueryClient()
  const key = ['work-money', projectId]
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<Money>(`/api/work/projects/${projectId}/money`) })
  const [budget, setBudget] = useState('')
  const put = useMutation({ mutationFn: () => fetchApi(`/api/work/projects/${projectId}/money`, { method: 'PUT', body: JSON.stringify({ budget: budget.trim() === '' ? null : Number(budget) }) }), onSuccess: () => { setBudget(''); qc.invalidateQueries({ queryKey: key }) }, onError: (e: Error) => notify.error(e.message) })
  const link = useMutation({ mutationFn: (v: { expenseId: string; link: boolean }) => fetchApi(`/api/work/projects/${projectId}/money`, { method: 'POST', body: JSON.stringify(v) }), onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: (e: Error) => notify.error(e.message) })
  if (!data) return null
  const pct = data.budget ? Math.min(100, Math.round((data.spent / data.budget) * 100)) : 0
  return (
    <div className="space-y-1.5 rounded-xl border border-slate-200 p-2 text-xs">
      <p className="font-bold text-slate-700">💰 {L('Budget', 'الميزانية')}</p>
      {data.budget != null ? (
        <>
          <p className={data.over ? 'font-semibold text-rose-700' : 'text-slate-600'}>{egp(data.spent)} {L('of', 'من')} {egp(data.budget)}{data.over ? ` — ${L('over the budget', 'أكتر من الميزانية')}` : ` — ${L('left', 'فاضل')} ${egp(data.left ?? 0)}`}</p>
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${data.over ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${pct}%` }} /></div>
        </>
      ) : <p className="text-slate-400">{L('No budget yet', 'لسه مفيش ميزانية')}{data.spent ? ` · ${L('spent', 'اتصرف')} ${egp(data.spent)}` : ''}</p>}
      {data.canBudget && <div className="flex gap-1.5"><Input type="number" min={0} className="h-9" placeholder={L('Budget (EGP)', 'الميزانية (جنيه)')} value={budget} onChange={(e) => setBudget(e.target.value)} /><button disabled={put.isPending} type="button" onClick={() => put.mutate()} className="h-9 rounded-md border border-slate-200 px-3">{L('Save', 'حفظ')}</button></div>}
      {data.linked.map((e) => <p key={e.id} className="flex items-center justify-between gap-2"><span className="truncate">{e.title}</span><span className="shrink-0">{egp(e.amount)}{data.canLink && <button disabled={link.isPending} type="button" onClick={() => link.mutate({ expenseId: e.id, link: false })} className="ms-2 text-rose-600">×</button>}</span></p>)}
      {data.canLink && data.pickable.length > 0 && (
        <select className="h-9 w-full rounded-md border border-slate-200 bg-white px-2" value="" onChange={(e) => e.target.value && link.mutate({ expenseId: e.target.value, link: true })}>
          <option value="">{L('Link an expense from the treasury…', 'اربط مصروف من الخزنة…')}</option>
          {data.pickable.map((e) => <option key={e.id} value={e.id}>{String(e.date).slice(0, 10)} — {e.title} ({egp(e.amount)})</option>)}
        </select>
      )}
    </div>
  )
}

export function PointsBoard() {
  const { data } = useQuery({ queryKey: ['work-points'], queryFn: () => fetchApi<{ board: { id: string; name: string; points: number }[]; employeeOfMonth: { name: string; points: number; month: string } | null }>('/api/work/points?days=30'), retry: false })
  if (!data) return null
  return (
    <section className="space-y-1.5 rounded-2xl border border-emerald-200 bg-emerald-50 p-3 text-sm">
      <h2 className="font-bold text-emerald-900">🏅 {L('Points (last 30 days)', 'النقط (آخر 30 يوم)')}</h2>
      <p className="text-xs text-emerald-800">{L('A task done on time = 1, important / urgent +1, automatic +1.', 'المهمة في معادها = نقطة، ولو مهمة أو عاجلة نقطة زيادة، ولو تلقائية نقطة زيادة.')}</p>
      {data.employeeOfMonth && <p className="rounded-xl bg-white p-2 font-semibold">⭐ {L('Employee of the month', 'موظف الشهر')} ({data.employeeOfMonth.month}): {data.employeeOfMonth.name} — {data.employeeOfMonth.points}</p>}
      {!data.board.length ? <p className="text-emerald-700">—</p> : data.board.map((b, i) => <p key={b.id} className="flex justify-between gap-2"><span>{i + 1}. {b.name}</span><b>{b.points}</b></p>)}
    </section>
  )
}
