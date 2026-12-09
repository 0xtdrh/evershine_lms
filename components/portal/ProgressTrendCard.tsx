'use client'

/** 10-ب (owner 4/12): the parent sees the child's progress month by month — a score out of 100 and the change, never the words
 *  excellent / normal / needs support. Hidden until there is at least one month with a score. */
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'

/** «أولادي» (9/12, S609): the last month on top, compared with the child's own previous month only + one small tip. */
export function ProgressTrendCard({ studentId, tip }: { studentId: string; tip?: { en: string; ar: string } | null }) {
  const { data } = useQuery({ queryKey: ['edu-trend', studentId], queryFn: () => fetchApi<{ ym: string; score: number | null; change: number | null }[]>(`/api/education/student/${studentId}`), retry: false })
  const months = (data ?? []).filter((m) => m.score !== null)
  if (!months.length) return null
  const max = 100
  const last = months[months.length - 1]
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <h2 className="text-sm font-bold text-slate-900">📈 {L('Progress month by month', 'التطور شهر بشهر')}</h2>
      <p className="text-2xl font-bold text-slate-900" data-testid="trend-last">{last.score}
        {last.change ? <span className={`ms-2 rounded-full px-2 py-0.5 text-xs font-semibold ${last.change > 0 ? 'bg-emerald-50 text-emerald-700' : 'bg-rose-50 text-rose-700'}`}>{last.change > 0 ? L(`up ${last.change} on last month`, `طالع ${last.change} عن الشهر اللي فات`) : L(`down ${Math.abs(last.change)} on last month`, `نازل ${Math.abs(last.change)} عن الشهر اللي فات`)}</span> : null}
      </p>
      {tip && <p className="text-xs font-medium text-sky-800">{L(tip.en, tip.ar)}</p>}
      <p className="text-xs text-slate-500">{L('From attendance, homework, quizzes and the instructor’s rating (out of 100).', 'من الحضور والواجبات والكويزات وتقييم المدرب (من 100).')}</p>
      <div className="flex items-end gap-2">
        {(data ?? []).map((m) => (
          <div key={m.ym} className="flex flex-1 flex-col items-center gap-1">
            <span className="text-[11px] font-semibold text-slate-700">{m.score ?? '—'}</span>
            <div className="flex h-20 w-full items-end rounded-md bg-slate-50"><div className="w-full rounded-md bg-indigo-400" style={{ height: `${m.score ? Math.max(4, (m.score / max) * 100) : 0}%` }} /></div>
            <span className="text-[10px] text-slate-500">{m.ym.slice(5)}</span>
            {m.change ? <span className={`text-[10px] font-semibold ${m.change > 0 ? 'text-emerald-600' : 'text-rose-600'}`}>{m.change > 0 ? '▲' : '▼'}{Math.abs(m.change)}</span> : <span className="text-[10px]">&nbsp;</span>}
          </div>
        ))}
      </div>
    </section>
  )
}
