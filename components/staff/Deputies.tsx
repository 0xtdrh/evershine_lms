'use client'

/** S2682: who stands in for this person, from a day to a day, and which decisions he may take in that name. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay, cairoToday } from '@/lib/dates/cairo'
import { useSession } from 'next-auth/react'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { StatusPill } from '@/components/ui/status-pill'
import { ask } from '@/components/ui/confirm-dialog'
import { DEPUTY_POWERS, POWER_LABEL, type DeputyPower } from '@/lib/approvals/rules'
import { Field, selectClass, send } from '@/components/payroll/shared'

export interface DeputyRow { id: string; userId: string; name: string; deputyId: string; deputy: string; fromDate: string; toDate: string; powers: DeputyPower[]; maxAmount: number | null; note: string | null; state: string }

export function Deputies({ id, name, rows }: { id: string; name?: string; rows: DeputyRow[] }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const { data: session } = useSession()
  const { can } = useMyPermissions()
  const userId = id === 'me' ? session?.user?.id ?? '' : id, may = id === 'me' || userId === session?.user?.id || can('account_management', 'update')
  const [open, setOpen] = useState(false), [v, setV] = useState({ deputyId: '', fromDate: cairoToday(), toDate: cairoToday(), powers: [] as DeputyPower[], maxAmount: '', note: '' })
  const people = useQuery({ queryKey: ['stand-in-people'], queryFn: () => fetchApi<{ id: string; name: string }[]>('/api/staff/deputies?people=1'), enabled: open }).data ?? []
  const day = (d: string) => (locale === 'ar' ? arDay(d) : d), money = v.powers.some((p) => POWER_LABEL[p].money)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['staff-part'] }); void qc.invalidateQueries({ queryKey: ['staff-days'] }) }
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 text-sm" data-testid="deputies">
      <div className="mb-2 flex items-center justify-between gap-2"><h2 className="font-bold text-slate-900">{L('Stand-in', 'النايب')}</h2>{may && !open && <Button size="sm" variant="outline" className="h-11 gap-1 bg-white" onClick={() => setOpen(true)}><Plus className="h-4 w-4" aria-hidden />{L('Choose', 'اختار نايب')}</Button>}</div>
      {!rows.length && !open && <p className="text-slate-500">{L('Nobody. Choose one before a leave: the work and the decisions go to him.', 'مفيش. اختار واحد قبل أي إجازة: الشغل والقرارات بيروحوله.')}</p>}
      {open && <div className="space-y-2 rounded-xl bg-slate-50 p-3">
        <Field label={name ? L(`Who stands in for ${name}?`, `مين نايب عن ${name}؟`) : L('Who stands in for you?', 'مين نايب عنك؟')}><select className={selectClass} value={v.deputyId} onChange={(e) => setV({ ...v, deputyId: e.target.value })}><option value="">{L('Choose', 'اختار')}</option>{people.filter((p) => p.id !== userId).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></Field>
        <div className="grid grid-cols-2 gap-2"><Field label={L('From', 'من')}><DateInput value={v.fromDate} min={cairoToday()} onChange={(e) => setV({ ...v, fromDate: e.target.value })} /></Field><Field label={L('To', 'لحد')}><DateInput value={v.toDate} min={v.fromDate} onChange={(e) => setV({ ...v, toDate: e.target.value })} /></Field></div>
        <fieldset><legend className="text-xs text-slate-600">{L('May he decide in this name? (optional)', 'يقرّر في إيه نيابة عنه؟ (اختياري)')}</legend><div className="mt-1 flex flex-wrap gap-2">{DEPUTY_POWERS.map((p) => { const on = v.powers.includes(p); return <button key={p} type="button" aria-pressed={on} className={`min-h-11 rounded-full border px-3 ${on ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-700'}`} onClick={() => setV({ ...v, powers: on ? v.powers.filter((x) => x !== p) : [...v.powers, p] })}>{L(POWER_LABEL[p].en, POWER_LABEL[p].ar)}</button> })}</div></fieldset>
        {money && <Field label={L('The most one decision may be worth (EGP)', 'أقصى مبلغ للقرار الواحد (ج.م)')}><Input className="h-11" inputMode="decimal" value={v.maxAmount} onChange={(e) => setV({ ...v, maxAmount: e.target.value })} /></Field>}
        <div className="flex gap-2"><Button className="h-11" disabled={!v.deputyId || (money && !(Number(v.maxAmount) > 0))} onClick={async () => { if (await send('/api/staff/deputies', 'POST', { ...v, userId, maxAmount: money ? v.maxAmount : null })) { setOpen(false); refresh() } }}>{L('Save', 'احفظ')}</Button><Button variant="ghost" className="h-11" onClick={() => setOpen(false)}>{L('Cancel', 'إلغاء')}</Button></div>
      </div>}
      <ul className="divide-y divide-slate-100">{rows.map((r) => (
        <li key={r.id} className="py-2"><div className="flex flex-wrap items-center justify-between gap-2"><b className="text-slate-800">{r.userId === userId ? r.deputy : L(`Stands in for ${r.name}`, `نايب عن ${r.name}`)}</b><StatusPill tone={r.state === 'NOW' ? 'good' : r.state === 'COMING' ? 'new' : 'off'}>{r.state === 'NOW' ? L('Now', 'دلوقتي') : r.state === 'COMING' ? L('Coming', 'جاي') : L('Over', 'خلص')}</StatusPill></div>
          <p className="text-xs text-slate-600">{day(r.fromDate)} ← {day(r.toDate)}{r.powers.length ? ` · ${r.powers.map((p) => L(POWER_LABEL[p].en, POWER_LABEL[p].ar)).join('، ')}` : ''}{r.maxAmount ? ` · ${L(`up to ${r.maxAmount} EGP`, `لحد ${r.maxAmount} ج.م`)}` : ''}</p>
          {may && ['NOW', 'COMING'].includes(r.state) && <button type="button" className="min-h-11 text-xs font-semibold text-rose-700" onClick={async () => { if (await ask(L('End it now?', 'توقفه دلوقتي؟')) && (await send(`/api/staff/deputies?id=${r.id}`, 'DELETE'))) refresh() }}>{L('End it', 'وقّفه')}</button>}</li>))}</ul>
    </section>
  )
}
