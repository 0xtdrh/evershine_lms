'use client'

/** N3: the «Selling» tab of Nova Daily — switch on, free days, the price of each plan (0 = not sold), sibling %, and the owner's numbers. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { egp } from '@/lib/i18n/money'
import { notify } from '@/lib/notify'
import { PLAN_NAMES, type PlanKey, type SalesSettings } from '@/lib/daily/sales-rules'

type Data = { settings: SalesSettings; numbers: { months: number; trials: number; paid: number; activeNow: number; trialToPaidPct: number; stopped: number; income: number } }
const input = 'h-10 w-full rounded-xl border border-slate-200 px-3 text-sm'

export function SalesAdmin() {
  const qc = useQueryClient()
  const { data, error } = useQuery({ queryKey: ['daily-sales'], queryFn: () => fetchApi<Data>('/api/daily/sales'), retry: false })
  const [v, setV] = useState<SalesSettings | null>(null)
  const s = v ?? data?.settings ?? null
  const save = useMutation({ mutationFn: () => fetchApi('/api/daily/sales', { method: 'PUT', body: JSON.stringify(s) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setV(null); void qc.invalidateQueries({ queryKey: ['daily-sales'] }) }, onError: (e: Error) => notify.error(e.message) })
  if (error) return <p className="rounded-2xl border bg-white p-4 text-sm text-slate-500">{L('Only the manager sees selling.', 'البيع للمدير بس.')}</p>
  if (!data || !s) return null
  const n = data.numbers
  return (
    <div className="space-y-4" data-testid="daily-sales">
      <section className="grid grid-cols-2 gap-2 sm:grid-cols-3">{[
        [L('Running now', 'شغّالين دلوقتي'), n.activeNow], [L('Free weeks', 'تجارب مجانية'), n.trials], [L('Paid', 'دفعوا'), n.paid],
        [L('Trial → paid', 'تجربة ← دفع'), `${n.trialToPaidPct}%`], [L('Stopped', 'وقفوا'), n.stopped], [L('Income', 'الدخل'), egp(Math.round(n.income))],
      ].map(([k, x]) => <div key={String(k)} className="rounded-2xl border bg-white p-3 text-center"><b className="block text-lg" dir="ltr">{x}</b><span className="text-xs text-slate-500">{k}</span></div>)}</section>
      <p className="text-xs text-slate-500">{L(`Last ${n.months} months. Children in a course play free and are not counted here.`, `آخر ${n.months} شهور. الأطفال اللي في كورس بيلعبوا ببلاش ومش محسوبين هنا.`)}</p>
      <section className="grid gap-3 rounded-2xl border bg-white p-4 sm:grid-cols-2">
        <label className="inline-flex items-center gap-2 text-sm font-semibold sm:col-span-2"><input type="checkbox" checked={s.on} onChange={(e) => setV({ ...s, on: e.target.checked })} data-testid="daily-sales-on" />{L('Sell Nova Daily to children outside the courses', 'بيع Nova Daily للأطفال اللي مش في كورسات')}</label>
        <label className="text-sm">{L('Free days (once per child)', 'أيام التجربة المجانية (مرة لكل طفل)')}<input type="number" min={0} max={30} value={s.trialDays} onChange={(e) => setV({ ...s, trialDays: Number(e.target.value) })} className={input} /></label>
        <label className="text-sm">{L('% off for brothers and sisters', 'خصم الإخوات %')}<input type="number" min={0} max={90} value={s.siblingPct} onChange={(e) => setV({ ...s, siblingPct: Number(e.target.value) })} className={input} /></label>
        {(Object.keys(PLAN_NAMES) as PlanKey[]).map((k) => <label key={k} className="text-sm">{L(`Price — ${PLAN_NAMES[k][0]} (0 = not sold)`, `السعر — ${PLAN_NAMES[k][1]} (0 = مش متاح)`)}<input type="number" min={0} value={s.prices[k]} onChange={(e) => setV({ ...s, prices: { ...s.prices, [k]: Number(e.target.value) } })} className={input} data-testid={`daily-price-${k}`} /></label>)}
        <label className="text-sm">{L('Tell the family N days before the free week ends', 'بلّغ العيلة قبل نهاية التجربة بكام يوم')}<input type="number" min={0} max={10} value={s.trialNoticeDays} onChange={(e) => setV({ ...s, trialNoticeDays: Number(e.target.value) })} className={input} /></label>
        <button type="button" disabled={!v || save.isPending} onClick={() => save.mutate()} className="h-10 self-end rounded-xl bg-slate-900 px-5 text-sm font-bold text-white disabled:opacity-50" data-testid="daily-sales-save">{L('Save', 'احفظ')}</button>
      </section>
    </div>
  )
}
