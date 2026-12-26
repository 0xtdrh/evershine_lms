'use client'

/** S2738 / S2745: calls, reports and the owner's own features — one line per child until somebody marks it done. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import type { packageTasks } from '@/lib/family-packages/engine'
import { DUTY_ROLE_LABEL } from '@/lib/family-packages/rules'

type Task = Awaited<ReturnType<typeof packageTasks>>[number]
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', day: 'numeric', month: 'long' })

export function PackageTasks({ quiet }: { quiet?: boolean }) {
  const qc = useQueryClient()
  const [done, setDone] = useState(false)
  const [busy, setBusy] = useState('')
  const { data, isError, refetch } = useQuery({ queryKey: ['package-tasks', done], queryFn: () => fetchApi<Task[]>(`/api/family-packages/tasks${done ? '?done=1' : ''}`), retry: false })
  if (quiet && !data?.length && !done) return null
  const mark = async (t: Task) => {
    setBusy(t.id)
    try { await fetchApi('/api/family-packages/tasks', { method: 'PATCH', body: JSON.stringify({ id: t.id, done: !t.doneAt }) }) } catch (e) { notify.error((e as Error).message) } finally { setBusy(''); void qc.invalidateQueries({ queryKey: ['package-tasks'] }); void qc.invalidateQueries({ queryKey: ['today'] }) }
  }
  return (
    <section className="space-y-2" data-testid="package-tasks">
      <div className="flex items-center justify-between gap-2">{quiet ? <h2 className="text-base font-bold text-slate-900">{L('Promised in their packages', 'من باقات الأطفال')}</h2> : <span />}<button type="button" className="min-h-10 text-sm font-semibold text-indigo-700" onClick={() => setDone(!done)}>{done ? L('What is left', 'اللي فاضل') : L('What was done', 'اللي اتعمل')}</button></div>
      {isError ? <ListEmpty title="" failed onRetry={() => refetch()} /> : data && !data.length ? <ListEmpty good={!done} title={done ? L('Nothing done yet', 'لسه مفيش حاجة اتعملت') : L('Nothing left to do', 'مفيش حاجة فاضلة')} /> : null}
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white empty:hidden">
        {(data ?? []).map((t) => (
          <li key={t.id}><label className="flex min-h-14 cursor-pointer items-center gap-3 p-3 text-sm">
            <input type="checkbox" className="h-5 w-5 shrink-0" checked={!!t.doneAt} disabled={busy === t.id} onChange={() => mark(t)} />
            <span className="min-w-0 flex-1"><b className="text-slate-900">{L(t.label, t.labelAr || t.label)}</b> — {t.student}<span className="block text-xs text-slate-500">{t.group} · {L(...(((r) => [r?.en ?? t.role, r?.ar ?? t.role]) (DUTY_ROLE_LABEL[t.role as 'TEACHER']) as [string, string]))}</span></span>
            <StatusPill tone={t.doneAt ? 'good' : t.late ? 'bad' : 'wait'}>{t.doneAt ? L('done', 'اتعملت') : L(`by ${day(t.dueDate)}`, `لحد ${day(t.dueDate)}`)}</StatusPill>
          </label></li>
        ))}
      </ul>
    </section>
  )
}
