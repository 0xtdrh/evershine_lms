'use client'

/** S156 / S175 (owner 3/12): each person's on-time %, and «why are we late» — to fix the cause, not blame the person. */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { L } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'

interface Report {
  days: number; total: number; done: number
  people: { id: string; name: string; done: number; onTime: number; lateNow: number; open: number; onTimePct: number | null }[]
  whyLate: { kind: string; en: string; ar: string; late: number; total: number; latePct: number; places: { name: string; n: number }[] }[]
}

export function TeamReport() {
  const [days, setDays] = useState(30)
  const { data, isLoading } = useQuery({ queryKey: ['work-report', days], queryFn: () => fetchApi<Report>(`/api/work/report?days=${days}`) })
  return (
    <div className="space-y-3">
      <div className="flex gap-1 rounded-xl bg-slate-100 p-1 text-sm font-semibold">{[7, 30, 90].map((d) => <button key={d} type="button" onClick={() => setDays(d)} className={`min-h-10 flex-1 rounded-lg ${days === d ? 'bg-white shadow-sm' : 'text-slate-500'}`}>{L(`${d} days`, arCount(d, AR_NOUN.day))}</button>)}</div>
      {isLoading || !data ? <PageSkeleton variant="list" rows={4} title={false} /> : (
        <>
          <p className="text-sm text-slate-600">{L(`${data.total} tasks · ${data.done} done`, `${arCount(data.total, AR_NOUN.task)} · ${data.done} خلصت`)}</p>
          <section className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
            <h2 className="font-bold text-slate-900">{L('Each person', 'كل موظف')}</h2>
            {!data.people.length && <p className="text-slate-400">—</p>}
            {data.people.map((p) => (
              <div key={p.id} className="space-y-0.5">
                <p className="flex justify-between gap-2"><span className="truncate">{p.name}</span><b className={p.onTimePct != null && p.onTimePct < 70 ? 'text-rose-700' : 'text-slate-900'}>{p.onTimePct == null ? '—' : `${p.onTimePct}%`}</b></p>
                <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${p.onTimePct != null && p.onTimePct < 70 ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${p.onTimePct ?? 0}%` }} /></div>
                <p className="text-[11px] text-slate-500">{L(`${p.done} done (${p.onTime} on time) · ${p.open} open · ${p.lateNow} late now`, `${p.done} خلصت (${p.onTime} في معادها) · ${p.open} مفتوحة · ${p.lateNow} متأخرة دلوقتي`)}</p>
              </div>
            ))}
          </section>
          <section className="space-y-1.5 rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm">
            <h2 className="font-bold text-amber-900">{L('Why are we late?', 'ليه بنتأخر؟')}</h2>
            <p className="text-xs text-amber-800">{L('The kinds of task late most — fix the cause (too much work, wrong person, too few hours).', 'أكتر أنواع المهام اللي بتتأخر — صلّح السبب (شغل كتير، شخص مش مناسب، ساعات قليلة).')}</p>
            {!data.whyLate.length && <p className="text-amber-700">{L('Nothing late 👏', 'مفيش حاجة متأخرة 👏')}</p>}
            {data.whyLate.map((k) => (
              <div key={k.kind} className="rounded-xl bg-white p-2">
                <p className="flex justify-between gap-2"><span>{L(k.en, k.ar)}</span><b>{k.late}/{k.total} ({k.latePct}%)</b></p>
                {!!k.places.length && <p className="text-[11px] text-slate-500">{k.places.map((p) => `${p.name} (${p.n})`).join(' · ')}</p>}
              </div>
            ))}
          </section>
        </>
      )}
    </div>
  )
}
