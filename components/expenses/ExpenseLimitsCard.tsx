'use client'

/**
 * Owner 8/12: follow-up of the expense limits — each person's last 7 days against the weekly limit, what waits,
 * how often the limits were passed, and the limits suggested from the last 90 days ("use the suggestion").
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { formatMoneyL as formatCurrency } from '@/lib/i18n/money'
import { ask } from '@/components/ui/confirm-dialog'

type Report = {
  settings: { on: boolean; single: number; weekly: number }
  people: { userId: string; name: string; week: number; count: number; waiting: number; limit: number; pct: number | null; state: 'OK' | 'NEAR' | 'OVER' }[]
  waiting: number
  last30: { total: number; overSingle: number; overWeekly: number }
  suggestion: { single: number; weekly: number; basedOn: number; waitNow: number; waitSuggested: number } | null
}

const BAR: Record<string, string> = { OK: 'bg-emerald-500', NEAR: 'bg-amber-500', OVER: 'bg-rose-500' }

export function ExpenseLimitsCard({ canChange }: { canChange: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const [open, setOpen] = useState(false)
  const { data } = useQuery({ queryKey: ['expense-limits'], queryFn: () => fetchApi<Report>('/api/expenses/limits'), staleTime: 60_000 })
  const apply = useMutation({
    mutationFn: (v: { single: number; weekly: number }) => fetchApi('/api/expenses/limits', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Limits saved', 'الحدود اتحفظت')); qc.invalidateQueries({ queryKey: ['expense-limits'] }); qc.invalidateQueries({ queryKey: ['treasury-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data || !data.settings.on) return null
  const near = data.people.filter((p) => p.state !== 'OK').length
  const sg = data.suggestion
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
      <button type="button" onClick={() => setOpen((o) => !o)} className="flex w-full flex-wrap items-center justify-between gap-2 text-start">
        <span className="font-semibold text-slate-900">{L('Expense limits follow-up', 'متابعة حدود المصاريف')}</span>
        <span className="flex flex-wrap gap-2 text-xs">
          <span className="rounded-full bg-slate-100 px-2 py-0.5">{L('One expense from', 'المصروف الواحد من')} {formatCurrency(data.settings.single)}</span>
          <span className="rounded-full bg-slate-100 px-2 py-0.5">{L('Weekly per person', 'أسبوعي للشخص')} {data.settings.weekly > 0 ? formatCurrency(data.settings.weekly) : L('off', 'مقفول')}</span>
          {data.waiting > 0 && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">{data.waiting} {L('waiting', 'مستني')}</span>}
          {near > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 font-semibold text-rose-700">{near} {L('near / over the weekly limit', 'قرّب / عدّى الأسبوعي')}</span>}
          <span className="text-slate-400">{open ? '▲' : '▼'}</span>
        </span>
      </button>
      {open && (
        <div className="mt-3 space-y-4">
          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-500">{L('Last 7 days per person', 'آخر 7 أيام لكل شخص')}</p>
            {data.people.length === 0 ? <p className="text-xs text-slate-400">{L('No expenses this week.', 'مفيش مصاريف الأسبوع ده.')}</p> : data.people.map((p) => (
              <div key={p.userId} className="space-y-1">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-medium text-slate-800">{p.name}</span>
                  <span className="text-slate-600">{formatCurrency(p.week)}{p.limit > 0 ? ` / ${formatCurrency(p.limit)}` : ''} · {p.count} {L('expense(s)', 'مصروف')}{p.waiting > 0 ? ` · ${p.waiting} ${L('waiting', 'مستني')}` : ''}</span>
                </div>
                {p.pct !== null && <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full ${BAR[p.state]}`} style={{ width: `${Math.min(100, p.pct)}%` }} /></div>}
              </div>
            ))}
          </div>
          <p className="text-xs text-slate-600">{L('Last 30 days:', 'آخر 30 يوم:')} {data.last30.total} {L('expense(s)', 'مصروف')} · {data.last30.overSingle} {L('over the one-expense limit', 'فوق حد المصروف الواحد')} · {data.last30.overWeekly} {L('over the weekly limit', 'فوق الحد الأسبوعي')}</p>
          <div className="rounded-lg border border-sky-200 bg-sky-50 p-3 text-xs text-sky-900">
            <p className="font-semibold">{L('Suggested limits', 'الحدود المقترحة')}</p>
            {!sg ? <p>{L('Needs at least 10 expenses in the last 90 days.', 'محتاج 10 مصاريف على الأقل في آخر 90 يوم.')}</p> : (
              <>
                <p className="mt-1">{L('From', 'من')} {sg.basedOn} {L('expense(s) in the last 90 days: 9 of every 10 expenses are under', 'مصروف في آخر 90 يوم: 9 من كل 10 مصاريف تحت')} {formatCurrency(sg.single)}، {L('and 9 of every 10 weeks of one person are under', 'و9 من كل 10 أسابيع للشخص تحت')} {formatCurrency(sg.weekly)}.</p>
                <p className="mt-1">{L('With the current limits', 'بالحدود الحالية')} {sg.waitNow} {L('would have waited; with the suggested ones', 'كانوا هيستنوا الموافقة؛ وبالمقترحة')} {sg.waitSuggested}.</p>
                {canChange && (sg.single !== data.settings.single || sg.weekly !== data.settings.weekly) && (
                  <button type="button" disabled={apply.isPending} className="mt-2 rounded-lg bg-sky-700 px-3 py-1.5 font-semibold text-white"
                    onClick={async () => { if (await ask(L(`Set the one-expense limit to ${sg.single} and the weekly limit to ${sg.weekly}?`, `تخلي حد المصروف الواحد ${sg.single} والأسبوعي ${sg.weekly}؟`))) apply.mutate({ single: sg.single, weekly: sg.weekly }) }}>
                    {L('Use the suggestion', 'استخدم الاقتراح')}
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
