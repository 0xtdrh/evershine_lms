'use client'

/** S2799: «needs your approval» — every request in one place: a tap for yes, a reason for no, or many at once. */
import { useState } from 'react'
import Link from 'next/link'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { Check, CheckCheck, Paperclip, X } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { statusName } from '@/lib/i18n/status'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { egp } from '@/components/payroll/shared'
import { useTodayTasks } from '@/hooks/use-pulse'
import { AREA_NAME, DECISIONS, type DecisionArea, type TaskKey } from '@/lib/today/catalog'
import type { Waiting, WaitKind } from '@/lib/approvals/waiting'

const KIND: Record<WaitKind, [string, string, string]> = {
  EXPENSE: ['Expense', 'مصروف', 'bg-amber-50 text-amber-800'], REFUND: ['Refund', 'استرداد', 'bg-rose-50 text-rose-800'], VOID: ['Cancel a receipt', 'إلغاء إيصال', 'bg-violet-50 text-violet-800'],
  DISCOUNT: ['Discount', 'خصم', 'bg-emerald-50 text-emerald-800'], WITHDRAW: ['Wallet withdrawal', 'سحب من المحفظة', 'bg-rose-50 text-rose-800'], TRANSFER: ['Transfer', 'تحويل بين الحسابات', 'bg-indigo-50 text-indigo-800'],
  BOX: ['Box difference', 'فرق في الخزنة', 'bg-amber-50 text-amber-800'], EXCUSE: ['Absence excuse', 'عذر غياب', 'bg-sky-50 text-sky-800'], LEAVE: ['Leave', 'إجازة', 'bg-sky-50 text-sky-800'],
}
interface Task { key: string; en: string; ar: string; href: string; urgent: boolean; count: number }
const day = (d: string, tz = 'Africa/Cairo') => new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: tz })
/** These two keep no reason, so none is asked. */
const noReason = (k: WaitKind) => k === 'TRANSFER' || k === 'BOX'
/** Each request is decided at the address it always had. */
function decideOne(w: Waiting, yes: boolean, why: string) {
  const call = (url: string, method: string, body: object) => fetchApi(url, { method, body: JSON.stringify(body) })
  const reason = why || undefined
  switch (w.kind) {
    case 'EXPENSE': return call(`/api/accountant/expenses/${w.id}/decision`, 'POST', { approve: yes, reason })
    case 'REFUND': return call(`/api/refunds/${w.id}`, 'PATCH', { action: yes ? 'approve' : 'reject', reason })
    case 'VOID': return call(`/api/payment-voids/${w.id}`, 'PATCH', { action: yes ? 'approve' : 'reject', note: reason })
    case 'DISCOUNT': return call('/api/discount-approvals', 'POST', { id: w.id, yes, note: reason })
    case 'WITHDRAW': return call(`/api/wallet/withdrawals/${w.id}`, 'PATCH', { action: yes ? 'approve' : 'reject', reason })
    case 'TRANSFER': return call(`/api/treasury/transfers/${w.id}`, 'PATCH', { action: yes ? 'approve' : 'reject' })
    case 'BOX': return call(`/api/treasury/counts/${w.id}`, 'PATCH', { action: yes ? 'approve' : 'reject' })
    case 'EXCUSE': return call(`/api/absence-excuses/${w.id}`, 'PATCH', { action: yes ? 'approve' : 'reject', note: reason })
    case 'LEAVE': return call(`/api/leaves/${w.id}`, 'PUT', { status: yes ? 'APPROVED' : 'REJECTED', remarks: reason })
  }
}

export default function ApprovalsPage() {
  useI18n()
  const qc = useQueryClient(), sa = useSession().data?.user?.role === 'SUPER_ADMIN'
  const { data, isLoading, error } = useQuery({ queryKey: ['approvals'], queryFn: () => fetchApi<Waiting[]>('/api/approvals') })
  const [kind, setKind] = useState<WaitKind | null>(null), [picked, setPicked] = useState<string[]>([]), [no, setNo] = useState<string | null>(null), [why, setWhy] = useState(''), [busy, setBusy] = useState(false)
  const all = data ?? [], shown = all.filter((w) => !kind || w.kind === kind), key = (w: Waiting) => `${w.kind}:${w.id}`
  const mine = shown.filter((w) => w.side === 'YOU'), rest = shown.filter((w) => w.side !== 'YOU'), chosen = mine.filter((w) => picked.includes(key(w)))
  const run = async (list: Waiting[], yes: boolean) => {
    setBusy(true)
    let done = 0
    const failed: string[] = []
    // one after the other: two answers never race for the same document number
    for (const w of list) try { await decideOne(w, yes, why); done++ } catch (e) { failed.push(`${w.title}: ${(e as Error).message}`) }
    setBusy(false); setNo(null); setWhy(''); setPicked([])
    if (done) notify.success(yes ? L(`Approved: ${done}`, `اتوافق على ${done}`) : L('Refused', 'اترفض'))
    if (failed.length) notify.error(failed.join('\n'))
    await qc.refetchQueries({ queryKey: ['approvals'] }) // first the list, then the number in the menu that is counted from it
    void qc.invalidateQueries()
  }
  const card = (w: Waiting) => (
    <li key={key(w)} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm" data-testid={`wait-${w.kind}`}>
      <div className="flex items-start gap-3">
        {w.side === 'YOU' && <input type="checkbox" className="mt-1 h-5 w-5" aria-label={L(`Choose ${w.title}`, `اختار ${w.title}`)} checked={picked.includes(key(w))} onChange={() => setPicked((p) => (p.includes(key(w)) ? p.filter((x) => x !== key(w)) : [...p, key(w)]))} />}
        <div className="min-w-0 flex-1 space-y-1">
          <p className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${KIND[w.kind][2]}`}>{L(KIND[w.kind][0], KIND[w.kind][1])}</span><b className="break-words text-slate-900">{w.title}</b></p>
          {w.day && <p className="text-slate-800">{L('Session of', 'حصة')} {day(w.day, 'UTC')}</p>}
          {w.count && <p className="text-slate-800">{L(`Should be ${egp(w.count.expected)} · counted ${egp(w.count.counted)}`, `المفروض ${egp(w.count.expected)} · اللي اتعد ${egp(w.count.counted)}`)}</p>}
          {w.leave && <p className="text-slate-800">{statusName(w.leave.type)} · {day(w.leave.from, 'UTC')}{w.leave.to.slice(0, 10) !== w.leave.from.slice(0, 10) && ` ← ${day(w.leave.to, 'UTC')}`}</p>}
          {w.note && <p className="break-words text-slate-700">{w.note}</p>}
          <p className="text-xs text-slate-500">{[w.by, w.place, day(w.at)].filter(Boolean).join(' · ')}{w.file && <a href={w.file} target="_blank" rel="noreferrer" className="ms-2 inline-flex items-center gap-1 font-medium text-indigo-700"><Paperclip className="h-3 w-3" />{L('Receipt', 'الإيصال')}</a>}</p>
        </div>
        {w.amount !== null && <div className="shrink-0 text-end"><b className="block text-base text-slate-900">{egp(w.amount)}</b>{w.percent !== null && <span className="text-xs text-slate-600">{w.percent}%</span>}{w.before !== null && w.before !== w.amount && <span className="text-xs text-amber-700">{L(`was ${w.before}`, `كان ${w.before}`)}</span>}</div>}
      </div>
      {no === key(w) ? (
        <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void run([w], false) }}>
          {!noReason(w.kind) && <Input autoFocus className="h-11 min-w-0 flex-1" maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder={L('Why not?', 'ليه لأ؟')} />}
          <Button type="submit" variant="destructive" className="h-11" disabled={busy || (!noReason(w.kind) && !why.trim())}>{L('Refuse', 'ارفض')}</Button><Button type="button" variant="ghost" className="h-11" onClick={() => setNo(null)}>{L('Back', 'رجوع')}</Button>
        </form>
      ) : w.side === 'ABOVE' ? <p className="text-xs font-medium text-amber-800">{L('Above your limit: it is with the one above you.', 'فوق حدك: مستني اللي أعلى منك.')}</p> : (
        <div className="flex gap-2"><Button className="h-11 flex-1 gap-1 sm:flex-none" disabled={busy} onClick={() => run([w], true)}><Check className="h-4 w-4" />{L('Approve', 'موافق')}</Button><Button variant="outline" className="h-11 gap-1" disabled={busy} onClick={() => { setNo(key(w)); setWhy('') }}><X className="h-4 w-4" />{L('No', 'لأ')}</Button></div>
      )}
    </li>
  )
  // the other decisions of the system: each opens its own page (a picture to look at, a group to choose, a statement to read)
  const others = useTodayTasks<Task>().data?.tasks.filter((t) => { const d = DECISIONS[t.key as TaskKey]; return d && !d.here }) ?? []
  const yours = all.filter((w) => w.side === 'YOU') // the numbers are what waits for him, never what is with somebody else
  const kinds = (Object.keys(KIND) as WaitKind[]).map((k) => ({ k, n: yours.filter((w) => w.kind === k).length })).filter((x) => x.n)
  return (
    <PageFrame width="max-w-3xl">
      <PageHeader icon={CheckCheck} title={L('Needs your approval', 'محتاج موافقتك')} help={L('Every decision in the system that waits for you, in one place.', 'كل قرار مستنيك في السيستم كله، في مكان واحد.')} />
      {sa && <p className="text-sm text-slate-600"><Link href="/dashboard/staff/settings" className="font-medium text-indigo-700">{L('Who approves, and up to how much', 'مين بيوافق ولحد كام')}</Link></p>}
      {kinds.length > 1 && <div className="flex gap-2 overflow-x-auto pb-1">{[{ k: null, n: yours.length }, ...kinds].map(({ k, n }) => <button key={k ?? 'all'} type="button" aria-pressed={kind === k} onClick={() => { setKind(k); setPicked([]) }} className={`min-h-11 shrink-0 rounded-full border px-3 text-sm ${kind === k ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-700'}`}>{k ? L(KIND[k][0], KIND[k][1]) : L('All', 'الكل')} {n}</button>)}</div>}
      {isLoading ? <div className="h-32 animate-pulse rounded-2xl bg-slate-100" /> : error ? <p className="text-sm text-rose-700">{(error as Error).message}</p> : !shown.length && !others.length && <p className="rounded-2xl border border-slate-200 bg-white p-6 text-center text-slate-600">{L('Nothing is waiting. All done!', 'مفيش حاجة مستنية. تمام!')}</p>}
      {mine.length > 1 && <div className="sticky top-2 z-10 flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-sm">
        <Button variant="outline" className="h-11" onClick={() => setPicked(chosen.length === mine.length ? [] : mine.map(key))}>{chosen.length === mine.length ? L('Clear', 'شيل الاختيار') : L('Choose all', 'اختار الكل')}</Button>
        {chosen.length > 0 && <Button className="h-11 gap-1" disabled={busy} onClick={() => run(chosen, true)}><CheckCheck className="h-4 w-4" />{L(`Approve ${chosen.length}`, `وافق على ${chosen.length}`)} · {egp(chosen.reduce((t, w) => t + (w.amount ?? 0), 0))}</Button>}
      </div>}
      <ul className="space-y-2">{mine.map(card)}</ul>
      {rest.length > 0 && (
        <details className="space-y-2" open={!mine.length && !sa}><summary className="min-h-11 cursor-pointer py-2 text-sm font-semibold text-slate-700">{sa ? L(`With the branch manager: ${rest.length}`, `عند مدير الفرع: ${rest.length}`) : L(`Above your limit: ${rest.length}`, `فوق حدك: ${rest.length}`)}</summary><ul className="mt-2 space-y-2">{rest.map(card)}</ul></details>
      )}
      {others.length > 0 && !kind && (
        <section className="space-y-3" data-testid="other-decisions">
          <h2 className="font-bold text-slate-900">{L('Decisions that need their own page', 'قرارات محتاجة تفتح صفحتها')}</h2>
          {(Object.keys(AREA_NAME) as DecisionArea[]).map((a) => { const list = others.filter((t) => DECISIONS[t.key as TaskKey]!.area === a); return list.length > 0 && (
            <div key={a} className="space-y-1"><h3 className="text-xs font-semibold text-slate-500">{L(AREA_NAME[a].en, AREA_NAME[a].ar)}</h3>
              <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">{list.map((t) => <li key={t.key}><Link href={t.href} className="flex min-h-12 items-center justify-between gap-3 px-3 py-2 text-sm text-slate-800"><span>{L(t.en, t.ar)}</span><b className={`shrink-0 rounded-full px-2 py-0.5 text-xs ${t.urgent ? 'bg-rose-600 text-white' : 'bg-slate-100 text-slate-700'}`}>{t.count}</b></Link></li>)}</ul></div>
          ) })}
        </section>
      )}
    </PageFrame>
  )
}
