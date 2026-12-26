'use client'

/** S2725: the sheet of one month. Who is different from last month comes first, with the reason; one press pays the chosen ones. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, Download, Loader2, Plus, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { roleName } from '@/lib/i18n/roles'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { MonthInput } from '@/components/ui/month-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { Skeleton } from '@/components/ui/skeleton'
import { ask } from '@/components/ui/confirm-dialog'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import type { SheetRow } from '@/lib/payroll/engine'
import { cardClass, egp, lastYm, send, thisYm } from './shared'

type Data = { ym: string; open: boolean; rows: SheetRow[]; totals: { ready: number; paid: number; partner: number; last: number } }
const STATE: Record<SheetRow['state'], { en: string; ar: string; tone: 'good' | 'wait' | 'off' | 'bad' }> = {
  READY: { en: 'Ready', ar: 'جاهز', tone: 'wait' }, WAITING: { en: 'Slip waits for approval', ar: 'قسيمة مستنية موافقة', tone: 'wait' }, PAID: { en: 'Paid', ar: 'اتصرف', tone: 'good' },
  NEGATIVE: { en: 'Owes more than he earned', ar: 'عليه أكتر من أجره', tone: 'bad' }, EMPTY: { en: 'Nothing this month', ar: 'مفيش أجر', tone: 'off' }, NO_DEAL: { en: 'No deal written', ar: 'مالوش اتفاق', tone: 'bad' },
}

export function PayrollSheet() {
  useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [ym, setYm] = useState(lastYm), [off, setOff] = useState<string[]>([]), [method, setMethod] = useState('Cash'), [busy, setBusy] = useState(false)
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['payroll', ym], queryFn: () => fetchApi<Data>(`/api/payroll?month=${ym}`) })
  const rows = [...(data?.rows ?? [])].sort((a, b) => rank(a) - rank(b) || b.net - a.net)
  const payable = rows.filter((r) => r.state === 'READY' && (!data?.open || r.left))
  const chosen = payable.filter((r) => !off.includes(r.userId)), total = chosen.reduce((s, r) => s + r.net, 0)
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['payroll'] }) }
  const pay = async () => {
    if (!(await ask(L(`Pay ${chosen.length} salaries, ${egp(total)}? Each one gets a slip and it cannot be undone from here.`, `تصرف ${arCount(chosen.length, { one: 'مرتب واحد', two: 'مرتبين', few: 'مرتبات', many: 'مرتب' } as never)} بـ ${egp(total)}؟ كل واحد هتطلعله قسيمة، ومش هينفع ترجع فيها من هنا.`)))) return
    setBusy(true)
    try {
      const r = await fetchApi<{ done: unknown[]; left: { userId: string; why: string }[] }>('/api/payroll', { method: 'POST', body: JSON.stringify({ month: ym, method, people: chosen.map((c) => ({ userId: c.userId, net: c.net })) }) })
      if (r.done.length) notify.success(L(`${r.done.length} paid`, `اتصرف ${r.done.length}`))
      for (const x of r.left) notify.error(`${rows.find((y) => y.userId === x.userId)?.name ?? ''}: ${x.why}`)
    } catch (e) { notify.error((e as Error).message) }
    setBusy(false); refresh()
  }
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <MonthInput value={ym} onChange={(v) => { setYm(v); setOff([]) }} max={thisYm()} className="h-11 w-44" />
        <a className="ms-auto inline-flex h-11 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-sm text-slate-700" href={`/api/payroll?month=${ym}&format=xlsx`}><Download className="h-4 w-4" aria-hidden />Excel</a>
      </div>
      {data && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Num t={L('Ready to pay', 'جاهز للصرف')} v={egp(data.totals.ready)} strong /><Num t={L('Paid', 'اتصرف')} v={egp(data.totals.paid)} />
        <Num t={L('Last month', 'الشهر اللي فات')} v={egp(data.totals.last)} />{data.totals.partner > 0 && <Num t={L('Partners carry', 'على الشركاء')} v={egp(data.totals.partner)} />}
      </dl>}
      {data?.open && <p className="rounded-xl bg-amber-50 p-3 text-sm text-amber-900">{L('This month is not finished: the numbers still move. It can be paid when it ends.', 'الشهر لسه مخلصش والأرقام بتتحرك. الصرف لما يخلص.')}</p>}
      {isLoading && Array.from({ length: 3 }).map((_, i) => <Skeleton key={i} className="h-24 w-full rounded-2xl" />)}
      {isError && <ListEmpty title="" failed onRetry={() => refetch()} />}
      {data && !rows.length && <ListEmpty title={L('No staff yet', 'مفيش موظفين لسه')} />}
      <div className="grid gap-3 lg:grid-cols-2">{rows.map((r) => <Person key={r.userId} r={r} ym={ym} canPick={can('salaries', 'approve') && payable.includes(r)} on={!off.includes(r.userId)} toggle={() => setOff((o) => (o.includes(r.userId) ? o.filter((x) => x !== r.userId) : [...o, r.userId]))} canWrite={can('salaries', 'create')} refresh={refresh} />)}</div>
      {can('salaries', 'approve') && payable.length > 0 && (
        <div className="sticky bottom-20 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 shadow-lg md:bottom-3">
          <div className="min-w-36 flex-1"><PaymentMethodSelect value={method} onValueChange={setMethod} /></div>
          <Button className="h-11 flex-1" disabled={busy || !chosen.length} onClick={pay} data-testid="payroll-pay">{busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}{L(`Approve and pay ${egp(total)}`, `اعتمد واصرف ${egp(total)}`)}</Button>
        </div>
      )}
    </div>
  )
}
/** what needs an eye first: no deal, owes money, different from last month; then the rest; paid at the end */
const rank = (r: SheetRow) => (r.state === 'NO_DEAL' || r.state === 'NEGATIVE' ? 0 : r.state === 'READY' ? (r.why.length ? 1 : 2) : r.state === 'WAITING' ? 3 : r.state === 'EMPTY' ? 5 : 4)

function Num({ t, v, strong }: { t: string; v: string; strong?: boolean }) {
  return <div className={cardClass}><dt className="text-xs text-slate-500">{t}</dt><dd className={`text-slate-900 ${strong ? 'text-lg font-bold' : 'font-semibold'}`}>{v}</dd></div>
}

function Person({ r, ym, canPick, on, toggle, canWrite, refresh }: { r: SheetRow; ym: string; canPick: boolean; on: boolean; toggle: () => void; canWrite: boolean; refresh: () => void }) {
  const [open, setOpen] = useState(false), [extra, setExtra] = useState<{ sign: 1 | -1; amount: string; reason: string } | null>(null)
  const s = STATE[r.state], editable = canWrite && !['PAID', 'WAITING'].includes(r.state)
  const addExtra = async () => { if (extra && (await send('/api/payroll/extras', 'POST', { userId: r.userId, ym, amount: extra.sign * Number(extra.amount), reason: extra.reason }))) { setExtra(null); refresh() } }
  return (
    <article className={cardClass} data-testid="payroll-row">
      <header className="flex items-start gap-2">
        {canPick && <input type="checkbox" className="mt-1.5 h-5 w-5" checked={on} onChange={toggle} aria-label={L(`Pay ${r.name}`, `اصرف لـ ${r.name}`)} />}
        <div className="min-w-0 flex-1"><h3 className="truncate font-bold text-slate-900">{r.name}</h3><p className="text-xs text-slate-500">{r.designation || roleName(r.role, L('en', 'ar') as 'en' | 'ar')}{r.left ? ` · ${L('left', 'مشي')}` : ''}</p></div>
        <div className="text-end"><p className="text-lg font-bold text-slate-900">{egp(r.net)}</p>{r.last !== null && r.last !== r.net && <p className="text-xs text-slate-500">{L('last month', 'الشهر اللي فات')} {egp(r.last)}</p>}</div>
      </header>
      <div className="mt-2 flex flex-wrap items-center gap-2"><StatusPill tone={s.tone as never}>{L(s.en, s.ar)}</StatusPill>
        {r.why.map((w, i) => <span key={i} className={`rounded-full px-2 py-0.5 text-xs ${w.diff > 0 ? 'bg-emerald-50 text-emerald-800' : 'bg-rose-50 text-rose-800'}`}>{L(w.en, w.ar)}</span>)}</div>
      {r.state === 'NO_DEAL' && <p className="mt-2 text-sm text-slate-600">{L('Write his deal in «Deals» and the sheet counts it.', 'اكتب اتفاقه من «الاتفاقات» والكشف يتحسب لوحده.')}</p>}
      {(r.lines.length > 0 || editable) && <button type="button" className="mt-2 flex min-h-11 items-center gap-1 text-sm text-sky-700" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown className={`h-4 w-4 transition-transform ${open ? 'rotate-180' : ''}`} aria-hidden />{L('How it is counted', 'اتحسب إزاي')}</button>}
      {open && <div className="space-y-2">
        <ul className="divide-y divide-slate-100 text-sm">
          {r.lines.map((l, i) => { const x = r.extras.find((e) => l.key === `EXTRA:${e.id}`); return (
            <li key={i} className="flex items-center gap-2 py-2"><span className="flex-1 text-slate-700">{L(l.en, l.ar)}{l.partnerId ? <span className="text-xs text-slate-500"> · {L('the partner carries it', 'على الشريك')}</span> : null}</span><b dir="ltr" className={l.amount < 0 ? 'text-rose-700' : 'text-slate-900'}>{l.amount.toLocaleString('en-US')}</b>
              {x && editable && <button type="button" className="grid h-9 w-9 place-items-center text-slate-500" aria-label={L('Remove', 'شيل')} onClick={async () => { if (await send(`/api/payroll/extras?id=${x.id}`, 'DELETE')) refresh() }}><X className="h-4 w-4" aria-hidden /></button>}</li>) })}
        </ul>
        {editable && (extra ? <div className="flex flex-wrap items-center gap-2">
          <select className="h-11 rounded-md border border-slate-200 bg-white px-2 text-sm" value={extra.sign} onChange={(e) => setExtra({ ...extra, sign: Number(e.target.value) as 1 | -1 })} aria-label={L('Bonus or deduction', 'مكافأة ولا خصم')}><option value={1}>{L('Bonus', 'مكافأة')}</option><option value={-1}>{L('Deduction', 'خصم')}</option></select>
          <Input className="h-11 w-28" inputMode="decimal" placeholder={L('Amount', 'المبلغ')} value={extra.amount} onChange={(e) => setExtra({ ...extra, amount: e.target.value })} />
          <Input className="h-11 min-w-40 flex-1" placeholder={L('Reason', 'السبب')} value={extra.reason} onChange={(e) => setExtra({ ...extra, reason: e.target.value })} />
          <Button className="h-11" onClick={addExtra} disabled={!(Number(extra.amount) > 0) || extra.reason.trim().length < 3}>{L('Add', 'ضيف')}</Button><Button variant="ghost" className="h-11" onClick={() => setExtra(null)}>{L('Cancel', 'إلغاء')}</Button>
        </div> : <Button size="sm" variant="outline" className="h-11 gap-1 bg-white" onClick={() => setExtra({ sign: 1, amount: '', reason: '' })}><Plus className="h-4 w-4" aria-hidden />{L('Bonus or deduction', 'مكافأة أو خصم')}</Button>)}
      </div>}
    </article>
  )
}
