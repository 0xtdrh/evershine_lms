'use client'

/**
 * FIN-1 — Accounts & cash boxes: the balance of every account (and money not placed yet), every movement in / out,
 * transfers between accounts (another person approves), the end-of-day cash count, expense categories and settings.
 * Tabs open from links (?tab=) — today's tasks, settings / reports centres.
 */

import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { ask } from '@/components/ui/confirm-dialog'
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { DataExchangeButtons } from '@/components/data/DataExchangeButtons'
import { BoxDiffs } from '@/components/treasury/BoxDiffs'
import { BudgetTab } from '@/components/treasury/BudgetTab'
import { CashflowTab, ReconcileTab, WhereMoneyTab } from '@/components/treasury/FinanceTabs'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { ACCOUNT_KINDS, ACCOUNT_KIND_LABEL, MOVEMENT_KIND_LABEL, type AccountKind, type MovementKind } from '@/lib/treasury/rules'
import { EGP_DENOMINATIONS, countDifference, denominationTotal } from '@/lib/treasury/denominations'
import { ArrowDownLeft, ArrowUpRight, Landmark, Loader2 } from 'lucide-react'
import { DateInput } from '@/components/ui/date-input'

interface Account { id: string; name: string; kind: AccountKind | 'PARTNER'; campus: string | null; balance: number; in: number; out: number; isActive: boolean; countedToday: string | null }
interface Overview { accounts: Account[]; unplaced: { count: number; in: number; out: number } }
interface Movement { id: string; date: string; direction: 'IN' | 'OUT'; amount: number; kind: MovementKind; method: string | null; note: string | null; account: string | null }
interface Transfer { id: string; number: string | null; from: string; to: string; amount: number; date: string; note: string | null; status: string; mine: boolean }
interface Count { id: string; account: string; date: string; expected: number | null; counted: number; difference: number | null; note: string | null; status: string; mine: boolean }
/** J01: a cash box to count; balance = null for someone who only counts (a blind count) */
interface Box { id: string; name: string; campus: string | null; countedToday: boolean; balance: number | null }

const money = (n: number, ar: boolean) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${ar ? 'ج.م' : 'EGP'}`
const STATUS: Record<string, [string, string, string]> = {
  PENDING: ['Waiting approval', 'مستني موافقة', 'bg-amber-50 text-amber-700 border-amber-200'],
  APPROVED: ['Approved', 'اتوافق عليه', 'bg-emerald-50 text-emerald-700 border-emerald-200'],
  REJECTED: ['Rejected', 'اترفض', 'bg-rose-50 text-rose-700 border-rose-200'],
  CANCELLED: ['Cancelled', 'اتلغى', 'bg-slate-50 text-slate-500 border-slate-200'],
}

// S820: «held by a partner» accounts are listed last, and are not money in our hands
const KIND_ORDER = [...ACCOUNT_KINDS, 'PARTNER'] as const

export default function TreasuryPage() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const [tab, setTab] = useUrlTab()
  const { can, role } = useMyPermissions()
  const seeFinance = can('financial_reports', 'read') || can('treasury', 'approve') // same rule as lib/finance/engine canSeeFinance
  // J01 (owner 14/11): someone with only "cash_count" (a secretary) sees the daily count of her box and nothing else
  const countOnly = !can('treasury', 'read') && can('cash_count', 'read')
  const { data, isLoading } = useQuery({ queryKey: ['treasury'], queryFn: () => fetchApi<Overview>('/api/treasury'), enabled: !countOnly })
  const [selected, setSelected] = useState<string | null>(null)
  const refresh = () => ['treasury', 'treasury-moves', 'treasury-transfers', 'treasury-counts', 'treasury-boxes', 'today-tasks'].forEach((k) => qc.invalidateQueries({ queryKey: [k] }))
  const accounts = (data?.accounts ?? []).filter((a) => a.isActive)
  const status = (s: string) => { const x = STATUS[s] ?? STATUS.PENDING; return <span className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${x[2]}`}>{ar ? x[1] : x[0]}</span> }

  if (countOnly) return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><Landmark className="h-7 w-7 text-indigo-600" /> {L('Daily cash count', 'جرد الخزنة')}</h1>
        <p className="mt-1 text-sm text-slate-500">{L('Count the cash in your box at the end of the day and write what you counted. A difference goes to the manager.', 'اعدّ الفلوس اللي في خزنتك آخر اليوم واكتب اللي عدّيته. لو فيه فرق بيروح للمدير.')}</p>
      </div>
      <Counts ar={ar} canCreate={can('cash_count', 'create')} canApprove={false} onDone={refresh} status={status} />
    </div>
  )

  const cur = tab ?? 'accounts'
  return (
    <PageFrame>
      <PageHeader
        icon={ICONS.treasury}
        title={L('Accounts & cash boxes', 'الحسابات والخزن')}
        help={L('Where the money is now: every payment, expense, salary and refund is recorded on its account automatically.', 'الفلوس فين دلوقتي: كل دفعة ومصروف ومرتب واسترداد بيتسجل على حسابه لوحده.')}
        more={[{ label: L('Expenses', 'المصاريف'), href: '/dashboard/accountant/expenses' }, { label: L('Month close', 'قفل الشهر'), href: '/dashboard/month-close' }]}
      />
      <ScreenNumbers screen="treasury" pick={(n) => n.key === 'TR_TRANSFERS' ? { active: cur === 'transfers', onClick: () => setTab('transfers') } : n.key === 'TR_COUNTS' ? { active: cur === 'counts', onClick: () => setTab('counts') } : n.key === 'TR_TOTAL' ? { active: cur === 'accounts', onClick: () => setTab('accounts') } : undefined} />
      <AttentionLine screen="treasury" />
      <BoxDiffs onDone={refresh} />
      <div className="print:hidden"><DataExchangeButtons dataset="movements" /></div>
      <Tabs value={cur} onValueChange={setTab}>
        <TabsList className="flex w-full justify-start overflow-x-auto">
          <TabsTrigger value="accounts">{L('Balances', 'الأرصدة')}</TabsTrigger>
          <TabsTrigger value="transfers">{L('Transfers', 'التحويلات')}</TabsTrigger>
          <TabsTrigger value="counts">{L('Daily cash count', 'جرد الخزنة')}</TabsTrigger>
          {seeFinance && <TabsTrigger value="cashflow">{L('Cash flow', 'التدفق النقدي')}</TabsTrigger>}
          {seeFinance && <TabsTrigger value="where">{L('Where the money went', 'الفلوس راحت فين')}</TabsTrigger>}
          {can('treasury', 'approve') && <TabsTrigger value="reconcile">{L('Bank reconciliation', 'مطابقة البنك')}</TabsTrigger>}
          {can('expenses', 'read') && <TabsTrigger value="budget">{L('Budget', 'الميزانية')}</TabsTrigger>}
          {can('expenses', 'update') && <TabsTrigger value="categories">{L('Expense categories', 'بنود المصاريف')}</TabsTrigger>}
          {['SUPER_ADMIN', 'ADMIN'].includes(role) && can('treasury', 'update') && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>

        <TabsContent value="accounts" className="mt-4 space-y-4">
          {isLoading && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
          {data && !accounts.length && (
            <p className="rounded-lg border border-dashed p-4 text-sm text-slate-600">{L('No accounts yet.', 'لسه مفيش حسابات.')} {can('treasury', 'update') && <Link className="font-semibold text-indigo-700 hover:underline" href="/dashboard/admin/finance-settings#accounts">{L('Add them in Settings → Payments', 'ضيفها من الإعدادات ← الدفع')}</Link>}</p>
          )}
          {accounts.length > 1 && (
            <p className="text-sm text-slate-600">{L('All accounts', 'كل الحسابات')}: <b className="text-lg text-slate-900">{money(accounts.filter((a) => a.kind !== 'PARTNER').reduce((t, a) => t + a.balance, 0), ar)}</b>{accounts.some((a) => a.kind === 'PARTNER') && <span className="ms-2 text-xs text-slate-500">{L('(without what partners still hold)', '(من غير اللي لسه عند الشركاء)')}</span>}</p>
          )}
          {KIND_ORDER.filter((k) => accounts.some((a) => a.kind === k)).map((k) => {
            const part = accounts.filter((a) => a.kind === k)
            return (
              <div key={k} className="space-y-2">
                <p className="text-xs font-semibold text-slate-500">{ar ? ACCOUNT_KIND_LABEL[k][1] : ACCOUNT_KIND_LABEL[k][0]} · {money(part.reduce((t, a) => t + a.balance, 0), ar)}</p>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {part.map((a) => (
              <button key={a.id} type="button" onClick={() => setSelected(selected === a.id ? null : a.id)} className={`rounded-xl border p-3 text-start transition hover:shadow-sm ${selected === a.id ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200 bg-white'}`}>
                <p className="text-xs text-slate-500">{ar ? ACCOUNT_KIND_LABEL[a.kind][1] : ACCOUNT_KIND_LABEL[a.kind][0]} · {a.campus ?? L('company', 'الشركة')}</p>
                <p className="font-semibold text-slate-800">{a.name}</p>
                <p className={`mt-1 text-2xl font-bold ${a.balance < 0 ? 'text-rose-600' : 'text-slate-900'}`}>{money(a.balance, ar)}</p>
                <p className="text-[11px] text-slate-500">↓ {money(a.in, ar)} · ↑ {money(a.out, ar)}{a.kind === 'CASH' && <> · {a.countedToday ? L('counted today', 'اتجردت النهارده') : <span className="font-semibold text-amber-700">{L('not counted today', 'ماتجردتش النهارده')}</span>}</>}</p>
              </button>
            ))}
          </div>
              </div>
            )
          })}
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {!!data?.unplaced.count && (
              <button type="button" onClick={() => setSelected(selected === 'unplaced' ? null : 'unplaced')} className={`rounded-xl border p-3 text-start ${selected === 'unplaced' ? 'border-amber-400 ring-2 ring-amber-100' : 'border-amber-200 bg-amber-50'}`}>
                <p className="text-xs text-amber-700">{L('Not placed in an account', 'مش متسجلة على حساب')}</p>
                <p className="font-semibold text-amber-900">{data.unplaced.count} {L('movements', 'حركة')}</p>
                <p className="text-[11px] text-amber-800">↓ {money(data.unplaced.in, ar)} · ↑ {money(data.unplaced.out, ar)}</p>
                <p className="mt-1 text-[11px] text-amber-800">{L('Set the account of the payment method in Settings → Payments.', 'حدد حساب طريقة الدفع من الإعدادات ← الدفع.')}</p>
              </button>
            )}
          </div>
          {selected && <Movements id={selected} ar={ar} />}
        </TabsContent>

        <TabsContent value="transfers" className="mt-4"><Transfers accounts={accounts} ar={ar} isSuper={role === 'SUPER_ADMIN'} canCreate={can('treasury', 'create')} canApprove={can('treasury', 'approve')} onDone={refresh} status={status} /></TabsContent>
        <TabsContent value="counts" className="mt-4"><Counts ar={ar} canCreate={can('treasury', 'create') || can('cash_count', 'create')} canApprove={can('treasury', 'approve')} onDone={refresh} status={status} /></TabsContent>
        {seeFinance && <TabsContent value="cashflow" className="mt-4"><CashflowTab /></TabsContent>}
        {seeFinance && <TabsContent value="where" className="mt-4"><WhereMoneyTab /></TabsContent>}
        {can('treasury', 'approve') && <TabsContent value="reconcile" className="mt-4"><ReconcileTab /></TabsContent>}
        {can('expenses', 'read') && <TabsContent value="budget" className="mt-4"><BudgetsLoader canEdit={can('finance_settings', 'update')} /></TabsContent>}
        {can('expenses', 'update') && <TabsContent value="categories" className="mt-4"><Categories /></TabsContent>}
        {['SUPER_ADMIN', 'ADMIN'].includes(role) && <TabsContent value="settings" className="mt-4"><TreasurySettingsCard /></TabsContent>}
      </Tabs>
    </PageFrame>
  )
}

/** The budget tab needs the branches the person may pick (same list as the payment routes). */
function BudgetsLoader({ canEdit }: { canEdit: boolean }) {
  const { data } = useQuery({ queryKey: ['treasury-routes'], queryFn: () => fetchApi<{ campuses: { id: string; name: string }[] }>('/api/treasury/routes') })
  const { data: rights } = useQuery({ queryKey: ['treasury'], queryFn: () => fetchApi<Overview>('/api/treasury') })
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  // company budgets only for people with every place (they see company accounts)
  const allPlaces = (rights?.accounts ?? []).some((a) => !a.campus) || data.campuses.length > 1
  return <BudgetTab campuses={data.campuses} allPlaces={allPlaces} canEdit={canEdit} />
}

function Movements({ id, ar }: { id: string; ar: boolean }) {
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const q = id === 'unplaced' ? 'unplaced=1' : `accountId=${id}`
  const { data, isLoading } = useQuery({ queryKey: ['treasury-moves', id, from, to], queryFn: () => fetchApi<Movement[]>(`/api/treasury/movements?${q}${from ? `&from=${from}` : ''}${to ? `&to=${to}` : ''}`) })
  return (
    <Card><CardContent className="space-y-2 pt-4">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <span className="font-semibold text-slate-700">{L('Movements', 'الحركات')}</span>
        <DateInput className="h-8 w-40" value={from} onChange={(e) => setFrom(e.target.value)} /><span>→</span><DateInput className="h-8 w-40" value={to} onChange={(e) => setTo(e.target.value)} />
      </div>
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : (
        <div className="max-h-[28rem] overflow-y-auto rounded-lg border">
          <table className="w-full text-xs">
            <thead className="sticky top-0 bg-slate-50 text-slate-500"><tr>
              <th className="p-2 text-start">{L('Date', 'التاريخ')}</th><th className="p-2 text-start">{L('What', 'إيه')}</th><th className="p-2 text-start">{L('Method', 'الطريقة')}</th>
              <th className="p-2 text-start">{L('Note', 'ملاحظة')}</th><th className="p-2 text-end">{L('Amount', 'المبلغ')}</th>
            </tr></thead>
            <tbody>
              {(data ?? []).map((m) => (
                <tr key={m.id} className="border-t">
                  <td className="p-2">{new Date(m.date).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB')}</td>
                  <td className="p-2">{ar ? MOVEMENT_KIND_LABEL[m.kind]?.[1] : MOVEMENT_KIND_LABEL[m.kind]?.[0]}</td>
                  <td className="p-2">{m.method ?? '—'}</td>
                  <td className="p-2 text-slate-500">{m.note ?? ''}</td>
                  <td className={`p-2 text-end font-semibold ${m.direction === 'IN' ? 'text-emerald-700' : 'text-rose-700'}`}>
                    <span className="inline-flex items-center gap-1">{m.direction === 'IN' ? <ArrowDownLeft className="h-3.5 w-3.5" /> : <ArrowUpRight className="h-3.5 w-3.5" />}{money(m.amount, ar)}</span>
                  </td>
                </tr>
              ))}
              {!data?.length && <tr><td colSpan={5} className="p-4 text-center text-slate-500">{L('No movements.', 'مفيش حركات.')}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </CardContent></Card>
  )
}

function Transfers({ accounts, ar, isSuper, canCreate, canApprove, onDone, status }: { accounts: Account[]; ar: boolean; isSuper: boolean; canCreate: boolean; canApprove: boolean; onDone: () => void; status: (s: string) => React.ReactNode }) {
  const { data } = useQuery({ queryKey: ['treasury-transfers'], queryFn: () => fetchApi<Transfer[]>('/api/treasury/transfers') })
  const [f, setF] = useState({ fromAccountId: '', toAccountId: '', amount: '', note: '' })
  // where money may go: own accounts + company accounts (bank…) when Settings allow branch → company deposits
  const { data: dest } = useQuery({ queryKey: ['treasury-transfers', 'destinations'], queryFn: () => fetchApi<{ id: string; name: string; company: boolean }[]>('/api/treasury/transfers/destinations'), enabled: canCreate })
  const targets = dest ?? accounts.map((a) => ({ id: a.id, name: a.name, company: false }))
  const ownIds = new Set(accounts.map((a) => a.id))
  const create = useMutation({
    mutationFn: () => fetchApi<{ status: string }>('/api/treasury/transfers', { method: 'POST', body: JSON.stringify({ ...f, amount: Number(f.amount) }) }),
    onSuccess: (r) => { const to = targets.find((x) => x.id === f.toAccountId)?.name ?? ''; const amt = money(Number(f.amount), ar); notify.success(r.status === 'PENDING' ? L(`${amt} to ${to} — sent; another person must approve it before it moves`, `${amt} لـ ${to} — اتبعت؛ لازم شخص تاني يوافق قبل ما يتحرك`) : L(`${amt} moved to ${to}`, `${amt} اتحوّلت لـ ${to}`)); setF({ fromAccountId: '', toAccountId: '', amount: '', note: '' }); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => fetchApi(`/api/treasury/transfers/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
    onSuccess: () => { notify.success(L('Done', 'تم')); onDone() }, onError: (e: Error) => notify.error(e.message),
  })
  const sel = 'h-9 rounded-md border border-slate-200 bg-white px-2 text-sm'
  return (
    <div className="space-y-4">
      {canCreate && accounts.length > 0 && targets.length > 1 && (
        <Card><CardContent className="flex flex-wrap items-end gap-2 pt-4 text-sm">
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('From', 'من')}</span>
            <select className={sel} value={f.fromAccountId} onChange={(e) => setF({ ...f, fromAccountId: e.target.value })}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name} ({money(a.balance, ar)})</option>)}</select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('To', 'إلى')}</span>
            <select className={sel} value={f.toAccountId} onChange={(e) => setF({ ...f, toAccountId: e.target.value })}><option value="">—</option>{targets.filter((a) => a.id !== f.fromAccountId).map((a) => <option key={a.id} value={a.id}>{a.name}{a.company && !ownIds.has(a.id) ? ` · ${L('company — needs approval', 'الشركة — محتاج موافقة')}` : ''}</option>)}</select></label>
          <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Amount', 'المبلغ')}</span><Input type="number" className="h-9 w-32" value={f.amount} onChange={(e) => setF({ ...f, amount: e.target.value })} />{(() => { const fr = accounts.find((x) => x.id === f.fromAccountId); return fr && fr.balance > 0 ? <button type="button" className="block text-[11px] text-indigo-700 underline" onClick={() => setF({ ...f, amount: String(fr.balance) })}>{L(`All of it (${money(fr.balance, ar)})`, `كل اللي فيها (${money(fr.balance, ar)})`)}</button> : null })()}</label>
          <label className="flex-1 space-y-1"><span className="block text-xs text-slate-500">{L('Note', 'ملاحظة')}</span><Input className="h-9" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} placeholder={L('e.g. deposit to the bank', 'مثلاً: توريد للبنك')} /></label>
          <Button disabled={!f.fromAccountId || !f.toAccountId || !(Number(f.amount) > 0) || create.isPending} onClick={() => create.mutate()}>{L('Transfer', 'حوّل')}</Button>
        </CardContent></Card>
      )}
      <div className="space-y-2">
        {(data ?? []).map((t) => (
          <div key={t.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
            <div>
              <p className="font-semibold">{t.from} → {t.to} · {money(t.amount, ar)}</p>
              <p className="text-xs text-slate-500">{t.number} · {new Date(t.date).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB')}{t.note ? ` · ${t.note}` : ''}</p>
            </div>
            <div className="flex items-center gap-2">
              {status(t.status)}
              {/* Super Admin may approve their own transfer (same rule as the server) */}
              {t.status === 'PENDING' && canApprove && (!t.mine || isSuper) && <>
                <Button disabled={act.isPending} size="sm" className="h-7 bg-emerald-600 text-xs hover:bg-emerald-700" onClick={() => act.mutate({ id: t.id, action: 'approve' })}>{L('Approve', 'موافقة')}</Button>
                <Button disabled={act.isPending} size="sm" variant="outline" className="h-7 text-xs text-rose-600" onClick={() => act.mutate({ id: t.id, action: 'reject' })}>{L('Reject', 'رفض')}</Button>
              </>}
              {t.status === 'PENDING' && t.mine && <Button disabled={act.isPending} size="sm" variant="ghost" className="h-7 text-xs" onClick={() => act.mutate({ id: t.id, action: 'cancel' })}>{L('Cancel', 'إلغاء')}</Button>}
            </div>
          </div>
        ))}
        {!data?.length && <p className="py-6 text-center text-sm text-slate-500">{L('No transfers yet.', 'لسه مفيش تحويلات.')}</p>}
      </div>
    </div>
  )
}

const COUNT_REASONS: [string, string][] = [['Water / small purchase', 'مياه / مشتريات صغيرة'], ['Petty expense not recorded', 'مصروف صغير ماتسجلش'], ['Change given', 'فكّة'], ['Shortage — unknown', 'عجز — مش معروف السبب'], ['Extra money — unknown', 'زيادة — مش معروف مصدرها']]

function Counts({ ar, canCreate, canApprove, onDone, status }: { ar: boolean; canCreate: boolean; canApprove: boolean; onDone: () => void; status: (s: string) => React.ReactNode }) {
  const { data } = useQuery({ queryKey: ['treasury-counts'], queryFn: () => fetchApi<Count[]>('/api/treasury/counts') })
  const { data: accounts = [] } = useQuery({ queryKey: ['treasury-boxes'], queryFn: () => fetchApi<Box[]>('/api/treasury/counts/boxes') })
  const [f, setF] = useState({ accountId: '', counted: '', note: '' })
  // owner suggestion K: count the notes by kind (the total fills itself) and see the difference before closing
  const [byNotes, setByNotes] = useState(false)
  const [pieces, setPieces] = useState<Record<string, string>>({})
  const reset = () => { setF({ accountId: '', counted: '', note: '' }); setPieces({}); setByNotes(false) }
  const create = useMutation({
    mutationFn: () => fetchApi<{ status: string; difference: number | null }>('/api/treasury/counts', { method: 'POST', body: JSON.stringify({ ...f, counted: Number(f.counted) }) }),
    onSuccess: (r) => { notify.success(r.difference === 0 ? L('Matches — closed', 'مظبوط — اتقفلت') : r.status === 'PENDING' && r.difference === null ? L('Saved — the manager reviews it', 'اتسجل — المدير هيراجعه') : r.status === 'PENDING' ? L(`Difference ${r.difference} — sent for approval`, `فيه فرق ${r.difference} — اتبعت للموافقة`) : L('Closed', 'اتقفلت')); reset(); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const act = useMutation({
    mutationFn: ({ id, action }: { id: string; action: string }) => fetchApi(`/api/treasury/counts/${id}`, { method: 'PATCH', body: JSON.stringify({ action }) }),
    onSuccess: () => { notify.success(L('Done', 'تم')); onDone() }, onError: (e: Error) => notify.error(e.message),
  })
  const box = accounts.find((a) => a.id === f.accountId)
  const blind = accounts.length > 0 && accounts.every((a) => a.balance === null) // J01: counts without balances — the close sheets show balances
  const diff = box && box.balance !== null && f.counted !== '' ? countDifference(box.balance, Number(f.counted)) : null
  const setPiece = (d: number, v: string) => {
    const next = { ...pieces, [String(d)]: v }
    setPieces(next)
    setF((x) => ({ ...x, counted: String(denominationTotal(next)) }))
  }
  const close = async () => {
    if (diff && !f.note.trim() && !(await ask(L(`There is a difference of ${diff}. Close without a note?`, `فيه فرق ${diff}. تقفل من غير ملاحظة؟`)))) return
    create.mutate()
  }
  const pending = (data ?? []).filter((c) => c.status === 'PENDING')
  const history = (data ?? []).filter((c) => c.status !== 'PENDING')
  const countRow = (c: Count) => (
    <div key={c.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
      <div>
        <p className="font-semibold">{c.account} · {new Date(c.date).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo' })}</p>
        <p className="text-xs text-slate-500">
          {c.expected !== null && <>{L('expected', 'المفروض')} {money(c.expected, ar)} · </>}{L('counted', 'الفعلي')} {money(c.counted, ar)}
          {c.difference !== null && <> · <b className={c.difference ? 'text-rose-700' : 'text-emerald-700'}>{L('difference', 'الفرق')} {money(c.difference, ar)}</b></>}{c.note ? ` · ${c.note}` : ''}
        </p>
      </div>
      <div className="flex items-center gap-2">
        {status(c.status)}
        {c.status === 'PENDING' && canApprove && !c.mine && <>
          <Button disabled={act.isPending} size="sm" className="h-7 bg-emerald-600 text-xs hover:bg-emerald-700" onClick={() => act.mutate({ id: c.id, action: 'approve' })}>{L('Approve the difference', 'وافق على الفرق')}</Button>
          <Button disabled={act.isPending} size="sm" variant="outline" className="h-7 text-xs text-rose-600" onClick={() => act.mutate({ id: c.id, action: 'reject' })}>{L('Reject', 'رفض')}</Button>
        </>}
      </div>
    </div>
  )
  return (
    <div className="space-y-4">
      {/* every cash box: counted today or not, one click to count it */}
      {accounts.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {accounts.map((a) => (
            <div key={a.id} className={`rounded-xl border p-3 text-sm ${a.countedToday ? 'border-emerald-200 bg-emerald-50/50' : 'border-amber-200 bg-amber-50/60'}`}>
              <p className="font-semibold text-slate-800">{a.name}</p>
              <p className="text-xs text-slate-500">{a.campus ?? L('company', 'الشركة')}{a.balance !== null ? ` · ${L('expected', 'المفروض')} ${money(a.balance, ar)}` : ''}</p>
              <div className="mt-2 flex items-center justify-between gap-2">
                <span className={`text-xs font-semibold ${a.countedToday ? 'text-emerald-700' : 'text-amber-700'}`}>{a.countedToday ? `✓ ${L('counted today', 'اتجردت النهارده')}` : L('not counted today', 'لسه ماتجردتش النهارده')}</span>
                {canCreate && !a.countedToday && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setF({ accountId: a.id, counted: '', note: '' })}>{L('Count now', 'جرد دلوقتي')}</Button>}
              </div>
            </div>
          ))}
        </div>
      )}

      {canCreate && accounts.length > 0 && (
        <Card><CardContent className="space-y-3 pt-4 text-sm">
          <div className="flex flex-wrap items-end gap-3">
            <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Cash box', 'الخزنة')}</span>
              <select className="h-10 rounded-md border border-slate-200 bg-white px-2 text-sm" value={f.accountId} onChange={(e) => setF({ ...f, accountId: e.target.value })}><option value="">—</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}</select></label>
            {box && box.balance !== null && <p className="pb-2.5 text-xs text-slate-500">{L('The system expects', 'المفروض يكون فيها')} <b className="text-slate-800">{money(box.balance, ar)}</b></p>}
          </div>
          {box && (
            <>
              <div className="flex flex-wrap items-end gap-3">
                <label className="space-y-1"><span className="block text-xs text-slate-500">{L('Counted now', 'العدّ الفعلي')}</span>
                  <Input type="number" inputMode="decimal" className="h-11 w-44 text-lg font-semibold" value={f.counted} readOnly={byNotes} onChange={(e) => setF({ ...f, counted: e.target.value })} /></label>
                {diff !== null && (
                  <p className={`pb-2.5 text-sm font-bold ${diff === 0 ? 'text-emerald-700' : 'text-rose-700'}`}>
                    {diff === 0 ? `✓ ${L('Matches', 'مظبوط')}` : `${L('Difference', 'الفرق')} ${diff > 0 ? '+' : ''}${money(diff, ar)}`}
                  </p>
                )}
                <label className="flex items-center gap-1 pb-2.5 text-xs text-slate-600"><input type="checkbox" checked={byNotes} onChange={(e) => { setByNotes(e.target.checked); if (e.target.checked) setF((x) => ({ ...x, counted: String(denominationTotal(pieces)) })) }} /> {L('Count by notes', 'العد بالفئات')}</label>
              </div>
              {byNotes && (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
                  {EGP_DENOMINATIONS.map((d) => (
                    <label key={d} className="space-y-0.5"><span className="block text-[11px] text-slate-500">{d} × </span>
                      <Input type="number" min={0} inputMode="numeric" className="h-9" value={pieces[String(d)] ?? ''} onChange={(e) => setPiece(d, e.target.value)} /></label>
                  ))}
                </div>
              )}
              <label className="block space-y-1"><span className="block text-xs text-slate-500">{L('Note (if there is a difference)', 'ملاحظة (لو فيه فرق)')}</span><Input className="h-10 w-full" value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} /></label>
              {diff ? <div className="flex flex-wrap gap-1">{/* fixes 18/11 (K01): ready reasons for a difference */}{COUNT_REASONS.map(([en, arr]) => <button key={en} type="button" onClick={() => setF({ ...f, note: L(en, arr) })} className={`rounded-full border px-2.5 py-1 text-xs ${f.note === L(en, arr) ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>{L(en, arr)}</button>)}</div> : null}
              <div className="flex flex-wrap gap-2">
                <Button disabled={f.counted === '' || create.isPending} onClick={close}>{L('Close the day', 'اقفل اليوم')}</Button>
                {!blind && <Button asChild size="sm" variant="ghost"><a href={`/reports/cash-day?account=${f.accountId}`} target="_blank" rel="noreferrer">{L('Sheet of this box', 'كشف الخزنة دي')}</a></Button>}
              </div>
            </>
          )}
        </CardContent></Card>
      )}

      {!blind && (
        <div className="flex flex-wrap gap-2">
          <Button asChild size="sm" variant="outline"><a href="/reports/cash-day" target="_blank" rel="noreferrer">🧾 {L("Today's cash-close sheet", 'كشف إقفال اليوم')}</a></Button>
        </div>
      )}

      {pending.length > 0 && (
        <div className="space-y-2">
          <p className="text-sm font-semibold text-amber-800">{L('Waiting for approval', 'مستنية موافقة')} ({pending.length})</p>
          {pending.map(countRow)}
        </div>
      )}
      <div className="space-y-2">
        {history.length > 0 && <p className="text-sm font-semibold text-slate-600">{L('Earlier counts', 'الجرد اللي فات')}</p>}
        {history.map(countRow)}
        {!data?.length && <p className="py-6 text-center text-sm text-slate-500">{L('No counts yet.', 'لسه مفيش جرد.')}</p>}
      </div>
    </div>
  )
}

function Categories() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['expense-categories-all'], queryFn: () => fetchApi<{ id: string; nameEn: string; nameAr: string; isActive: boolean; sortOrder: number }[]>('/api/expense-categories?all=1') })
  const [f, setF] = useState({ nameEn: '', nameAr: '' })
  const save = useMutation({
    mutationFn: (v: { id?: string; nameEn: string; nameAr: string; isActive?: boolean; sortOrder?: number }) => fetchApi(v.id ? `/api/expense-categories/${v.id}` : '/api/expense-categories', { method: v.id ? 'PATCH' : 'POST', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setF({ nameEn: '', nameAr: '' }); qc.invalidateQueries({ queryKey: ['expense-categories-all'] }); qc.invalidateQueries({ queryKey: ['expense-categories'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-3 text-sm">
      {(data ?? []).map((c) => (
        <div key={c.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border p-2 ${c.isActive ? 'border-slate-200' : 'border-slate-200 opacity-50'}`}>
          <span>{ar ? c.nameAr : c.nameEn} <span className="text-xs text-slate-400">· {ar ? c.nameEn : c.nameAr}</span></span>
          <Button disabled={save.isPending} size="sm" variant="ghost" className="h-7 text-xs" onClick={() => save.mutate({ id: c.id, nameEn: c.nameEn, nameAr: c.nameAr, isActive: !c.isActive, sortOrder: c.sortOrder })}>{c.isActive ? L('Hide', 'إخفاء') : L('Show', 'إظهار')}</Button>
        </div>
      ))}
      <div className="flex flex-wrap gap-2">
        <Input className="h-9 w-56" placeholder={L('English name', 'الاسم بالإنجليزي')} value={f.nameEn} onChange={(e) => setF({ ...f, nameEn: e.target.value })} />
        <Input className="h-9 w-56" dir="rtl" placeholder="الاسم بالعربي" value={f.nameAr} onChange={(e) => setF({ ...f, nameAr: e.target.value })} />
        <Button size="sm" className="h-9" disabled={f.nameEn.trim().length < 2 || f.nameAr.trim().length < 2 || save.isPending} onClick={() => save.mutate(f)}>{L('Add category', 'إضافة بند')}</Button>
      </div>
    </div>
  )
}

function TreasurySettingsCard() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['treasury-settings'], queryFn: () => fetchApi<{ dailyCloseRequired: boolean; closeAfterHour: number; tolerance: number; transferNeedsApproval: boolean; branchToCompany: boolean; expenseApprovalOn: boolean; expenseApprovalFrom: number; cashRefundFrom: number; expenseWeeklyFrom: number }>('/api/treasury/settings') })
  const save = useMutation({
    mutationFn: (v: Record<string, unknown>) => fetchApi('/api/treasury/settings', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['treasury-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  return (
    <div className="space-y-3 text-sm">
      <label className="flex items-center gap-2"><input type="checkbox" checked={data.dailyCloseRequired} onChange={(e) => save.mutate({ dailyCloseRequired: e.target.checked })} />{L('Cash boxes are counted every day', 'الخزن بتتجرد كل يوم')}</label>
      <label className="flex items-center gap-2">{L('Remind after (hour, Cairo)', 'التذكير بعد الساعة (توقيت القاهرة)')}<Input type="number" min={0} max={23} className="h-8 w-20" defaultValue={data.closeAfterHour} onBlur={(e) => save.mutate({ closeAfterHour: Number(e.target.value) })} /></label>
      <label className="flex items-center gap-2">{L('Differences approved automatically up to', 'الفرق اللي بيتوافق عليه لوحده لحد')}<Input type="number" min={0} className="h-8 w-24" defaultValue={data.tolerance} onBlur={(e) => save.mutate({ tolerance: Number(e.target.value) })} />{L('EGP', 'ج.م')}</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={data.transferNeedsApproval} onChange={(e) => save.mutate({ transferNeedsApproval: e.target.checked })} />{L('Transfers between accounts need a second person', 'التحويل بين الحسابات محتاج موافقة شخص تاني')}</label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={data.branchToCompany} onChange={(e) => save.mutate({ branchToCompany: e.target.checked })} />{L('Branch staff may send money from their branch to company accounts (e.g. deposit cash in the bank) — always approved by someone who sees every place', 'موظف الفرع يقدر يحوّل من حساب فرعه لحسابات الشركة (زي توريد الكاش للبنك) — ودايمًا محتاج موافقة حد شايف كل الأماكن')}</label>
      <div className="space-y-2 rounded-lg border border-slate-200 p-3">
        <label className="flex items-center gap-2"><input type="checkbox" checked={data.expenseApprovalOn} onChange={(e) => save.mutate({ expenseApprovalOn: e.target.checked })} />{L('Big expenses need a second person', 'المصاريف الكبيرة محتاجة موافقة شخص تاني')}</label>
        <label className="flex flex-wrap items-center gap-2">{L('From', 'من أول')}<Input type="number" min={0} className="h-8 w-28" defaultValue={data.expenseApprovalFrom} disabled={!data.expenseApprovalOn} onBlur={(e) => save.mutate({ expenseApprovalFrom: Number(e.target.value) })} />{L('EGP the expense waits for approval and is not counted until then', 'ج.م المصروف يستنى الموافقة ومايتحسبش لحد ما يتوافق عليه')}</label>
        <label className="flex flex-wrap items-center gap-2">{L('Weekly limit per person', 'حد أسبوعي للشخص')}<Input type="number" min={0} className="h-8 w-28" defaultValue={data.expenseWeeklyFrom} disabled={!data.expenseApprovalOn} onBlur={(e) => save.mutate({ expenseWeeklyFrom: Number(e.target.value) })} />{L('EGP — when one person’s expenses in the last 7 days reach it, the next ones wait too (so a big expense is not split into small ones). 0 = off', 'ج.م — لما مصاريف نفس الشخص في آخر 7 أيام توصل للرقم ده، اللي بعدها يستنى الموافقة برضه (عشان محدش يقسّم مصروف كبير لصغيرين). 0 = مقفول')}</label>
        <p className="text-xs text-slate-500">{L('Who approves: anyone with "Expenses: approve" on the Permissions page (Super Admin and Admin by default). The person who recorded it can not approve it — except Super Admin, whose own expenses never wait.', 'مين يوافق: أي حد عنده «المصاريف: approve» في صفحة الصلاحيات (الـ Super Admin والـ Admin من الأول). اللي سجّل المصروف مايقدرش يوافق عليه — ما عدا الـ Super Admin، ومصاريفه هو مابتستناش.')}</p>
      </div>
      <div className="space-y-1 rounded-lg border border-slate-200 p-3">
        <label className="flex flex-wrap items-center gap-2">{L('A cash refund above', 'استرداد كاش أكتر من')}<Input type="number" min={0} className="h-8 w-28" defaultValue={data.cashRefundFrom} onBlur={(e) => save.mutate({ cashRefundFrom: Number(e.target.value) })} />{L('EGP needs a second person', 'ج.م محتاج شخص تاني يوافق')}</label>
        <p className="text-xs text-slate-500">{L('The one who asked for it cannot approve it (Super Admin excepted). Back to the wallet never waits for this.', 'اللي طلبه مايقدرش يوافق عليه (ما عدا الـ Super Admin). الرجوع للمحفظة مالوش دعوة بالحد ده.')}</p>
      </div>
      <p className="rounded-lg bg-slate-50 p-3 text-xs text-slate-600">{L('Who counts, approves and manages accounts is set on the Permissions page ("Money accounts": create / approve / update).', 'مين يجرد ومين يوافق ومين يدير الحسابات بيتظبط من صفحة الصلاحيات («الحسابات والخزن»: create / approve / update).')}</p>
    </div>
  )
}
