'use client'

/**
 * a03 month close (2026-10-26) — close a finished month for the whole company or one branch, after checking what is
 * still waiting; the monthly financial report of each month (frozen when closed); a Super Admin reopens with a reason;
 * settings for the automatic close. Tabs open from links (?tab=settings).
 */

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
import { monthName, type MonthCloseSettings } from '@/lib/month-close/rules'
import type { MonthRow } from '@/lib/month-close/engine'
import { CalendarCheck, FileText, Loader2, Lock, LockOpen } from 'lucide-react'

interface ListData {
  scopes: { campusId: string | null; name: string }[]
  rows: MonthRow[]
  settings: MonthCloseSettings
  can: { close: boolean; reopen: boolean; settings: boolean }
}
interface ReportHead { totals: { netIncome: number; expenses: number; salaries: number; profit: number }; invoices: { count: number }; refunds: { count: number }; payHidden?: boolean }
interface PendingData { total: number; branches?: { id: string; name: string; status: 'LOCKED' | 'OPEN' | 'NONE' }[]; items: { key: string; count: number; en: string; ar: string; href: string }[] }

const scopeName = (s: { campusId: string | null; name: string }) => (s.campusId ? s.name : L('Whole company', 'الشركة كلها'))
const fmt = (iso: string | null, ar: boolean) => (iso ? new Date(iso).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: '2-digit', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }) : '')

function StatusBadge({ r }: { r: MonthRow }) {
  if (r.status === 'LOCKED') return (
    <span className="inline-flex items-center gap-1 rounded-full border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-700">
      <Lock className="h-3 w-3" />{r.byCompany ? L('Closed (whole company)', 'مقفول (الشركة كلها)') : r.auto ? L('Closed automatically', 'اتقفل تلقائي') : L('Closed', 'مقفول')}
    </span>
  )
  if (r.status === 'OPEN') return <span className="inline-flex items-center gap-1 rounded-full border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-700"><LockOpen className="h-3 w-3" />{L('Reopened', 'اتفتح تاني')}</span>
  return <span className="rounded-full border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-500">{L('Open', 'مفتوح')}</span>
}

function ClosePanel({ ym, scope, onDone, onBranch }: { ym: string; scope: { campusId: string | null; name: string }; onDone: () => void; onBranch: (id: string) => void }) {
  const ar = useI18n().locale === 'ar'
  const q = `ym=${ym}${scope.campusId ? `&campusId=${scope.campusId}` : ''}`
  const { data, isLoading } = useQuery({ queryKey: ['month-close-pending', q], queryFn: () => fetchApi<PendingData>(`/api/month-close/pending?${q}`) })
  // owner suggestion K03: show what will be frozen before closing
  const { data: rep } = useQuery({ queryKey: ['month-close-report', q], queryFn: () => fetchApi<{ report: ReportHead }>(`/api/month-close/report?${q}&live=1`) })
  const close = useMutation({
    mutationFn: () => fetchApi('/api/month-close', { method: 'POST', body: JSON.stringify({ ym, campusId: scope.campusId }) }),
    onSuccess: () => { notify.success(L('Month closed — its report is saved', 'الشهر اتقفل — والتقرير بتاعه اتحفظ')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const r = rep?.report
  const openBranches = (data?.branches ?? []).filter((b) => b.status !== 'LOCKED')
  const money = (n: number) => `${Math.round(n).toLocaleString('en-US')} ${L('EGP', 'ج.م')}`
  const confirmClose = async () => {
    const extra = data && data.total > 0 ? L(` ${data.total} thing(s) are still waiting.`, ` لسه فيه ${data.total} حاجة مستنية.`) : ''
    if ((await ask(L(`Close ${monthName(ym, 'en')} for ${scopeName(scope)}? Its numbers will not change after this.${extra}`, `تقفل ${monthName(ym, 'ar')} لـ ${scopeName(scope)}؟ أرقامه مش هتتغير بعد كده.${extra}`)))) close.mutate()
  }
  return (
    <div className="mt-2 space-y-3 rounded-lg border border-indigo-200 bg-indigo-50/40 p-3 text-sm">
      <p className="font-semibold">{L('Before closing', 'قبل القفل')} — {monthName(ym, ar ? 'ar' : 'en')} · {scopeName(scope)}</p>
      {isLoading && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
      {data && (
        <ul className="grid gap-1 sm:grid-cols-2">
          {data.items.map((i) => (
            <li key={i.key} className={`flex items-center justify-between gap-2 rounded-md px-2 py-1 ${i.count ? 'bg-rose-50 text-rose-800' : 'text-emerald-700'}`}>
              <span>{i.count ? '✗' : '✓'} {ar ? i.ar : i.en}{i.count ? <b> ({i.count})</b> : null}</span>
              {i.count > 0 && <Link href={i.href} className="text-xs font-semibold text-indigo-700 underline">{L('Open', 'افتح')}</Link>}
            </li>
          ))}
        </ul>
      )}
      {/* NB16 (owner 13/12): the company closes after its branches */}
      {data?.branches && data.branches.length > 0 && (
        <div className={`rounded-md border p-2 ${openBranches.length ? 'border-amber-200 bg-amber-50' : 'border-emerald-200 bg-emerald-50'}`} data-testid="close-branches">
          <p className="mb-1 text-xs font-semibold">{openBranches.length ? L('Close these branches first', 'اقفل الفروع دي الأول') : L('Every branch is closed', 'كل الفروع مقفولة')}</p>
          <ul className="space-y-1">
            {data.branches.map((b) => (
              <li key={b.id} className="flex items-center justify-between gap-2 text-sm">
                <span className={b.status === 'LOCKED' ? 'text-emerald-700' : 'text-amber-900'}>{b.status === 'LOCKED' ? '✓' : '✗'} {b.name}</span>
                {b.status !== 'LOCKED' && <button type="button" className="min-h-9 px-2 text-xs font-semibold text-indigo-700 underline" onClick={() => onBranch(b.id)}>{L('Close it', 'اقفله')}</button>}
              </li>
            ))}
          </ul>
        </div>
      )}
      {r && (
        <div className="rounded-md border border-slate-200 bg-white p-2">
          <p className="mb-1 text-xs font-semibold text-slate-500">{L('What will be frozen', 'اللي هيتجمّد')}</p>
          <div className="grid grid-cols-2 gap-x-4 gap-y-0.5 text-xs sm:grid-cols-3">
            <span>{L('Income', 'الدخل')}: <b>{money(r.totals.netIncome)}</b></span>
            <span>{L('Expenses', 'المصاريف')}: <b>{money(r.totals.expenses)}</b></span>
            {!r.payHidden && <span>{L('Salaries', 'المرتبات')}: <b>{money(r.totals.salaries)}</b></span>}
            <span>{L('Invoices made', 'فواتير اتعملت')}: <b>{r.invoices.count}</b></span>
            <span>{L('Refunds', 'الاسترداد')}: <b>{r.refunds.count}</b></span>
            {!r.payHidden && <span className={r.totals.profit < 0 ? 'text-rose-700' : 'text-emerald-700'}>{L('Profit', 'الربح')}: <b>{money(r.totals.profit)}</b></span>}
          </div>
        </div>
      )}
      <p className="text-xs text-slate-600">{L('After closing, nothing dated in this month can be added, changed or deleted, and the monthly report is saved as it is now. A late payment on an old invoice is still recorded — in the current month.', 'بعد القفل محدش يقدر يضيف أو يعدّل أو يمسح حاجة بتاريخ الشهر ده، والتقرير الشهري بيتحفظ زي ما هو دلوقتي. الدفعة المتأخرة على فاتورة قديمة بتتسجل عادي — في الشهر الحالي.')}</p>
      <div className="flex gap-2">
        <Button size="sm" disabled={!data || openBranches.length > 0 || close.isPending} onClick={confirmClose}>
          {close.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Lock className="me-1 h-4 w-4" />}
          {data && data.total > 0 ? L('Close anyway', 'اقفل برضه') : L('Close the month', 'اقفل الشهر')}
        </Button>
        <Button size="sm" variant="outline" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button>
      </div>
    </div>
  )
}

function ReopenPanel({ ym, scope, onDone }: { ym: string; scope: { campusId: string | null }; onDone: () => void }) {
  const [reason, setReason] = useState('')
  const reopen = useMutation({
    mutationFn: () => fetchApi('/api/month-close/reopen', { method: 'POST', body: JSON.stringify({ ym, campusId: scope.campusId, reason }) }),
    onSuccess: () => { notify.success(L('Month reopened', 'الشهر اتفتح')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 rounded-lg border border-amber-200 bg-amber-50/50 p-3 text-sm">
      <Input aria-label={L('Why reopen?', 'سبب الفتح')} className="h-9 max-w-md flex-1" placeholder={L('Why is it reopened? (kept in the history)', 'ليه بتفتحه؟ (بيتسجل)')} value={reason} onChange={(e) => setReason(e.target.value)} />
      <Button size="sm" variant="outline" disabled={reason.trim().length < 5 || reopen.isPending} onClick={() => reopen.mutate()}><LockOpen className="me-1 h-4 w-4" />{L('Reopen', 'افتح الشهر')}</Button>
      <Button size="sm" variant="ghost" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button>
    </div>
  )
}

function SettingsTab({ s, canSave }: { s: MonthCloseSettings; canSave: boolean }) {
  const qc = useQueryClient()
  const [v, setV] = useState(s)
  const save = useMutation({
    mutationFn: () => fetchApi('/api/month-close/settings', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['month-close'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Card><CardContent className="space-y-3 p-4 text-sm">
      <label className="flex items-center gap-2">
        <input type="checkbox" checked={v.autoLock} disabled={!canSave} onChange={(e) => setV({ ...v, autoLock: e.target.checked })} />
        {L('Close last month automatically (every branch, then the company)', 'اقفل الشهر اللي فات تلقائياً (كل الفروع وبعدها الشركة)')}
      </label>
      <label className="flex items-center gap-2">
        {L('On day', 'يوم')}
        <Input type="number" min={1} max={28} className="h-8 w-20" value={v.autoLockDay} disabled={!canSave} onChange={(e) => setV({ ...v, autoLockDay: Number(e.target.value) })} />
        {L('of the next month', 'من الشهر اللي بعده')}
      </label>
      <p className="text-xs text-slate-500">{L('The automatic close waits while something of that month is still waiting (receipts, refunds, expenses, salary slips…), and never closes again a month a Super Admin reopened.', 'القفل التلقائي بيستنى لو في حاجة من الشهر لسه مستنية (إيصالات، استرداد، مصاريف، قسايم مرتبات…)، وعمره ما يقفل تاني شهر الـ Super Admin فتحه.')}</p>
      <label className="flex items-center gap-2">
        {L('Remind in "your work today" from day', 'فكّرني في «شغلك النهارده» من يوم')}
        <Input type="number" min={1} max={28} className="h-8 w-20" value={v.remindDay} disabled={!canSave} onChange={(e) => setV({ ...v, remindDay: Number(e.target.value) })} />
      </label>
      {canSave && <Button size="sm" disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>}
    </CardContent></Card>
  )
}

/** Who closed / reopened the month, when and why. It was saved from day one but no screen showed it (final test 14/12). */
function MonthHistory({ ym, campusId }: { ym: string; campusId: string | null }) {
  const ar = useI18n().locale === 'ar'
  const { data, isLoading, error } = useQuery({
    queryKey: ['month-close-history', ym],
    queryFn: () => fetchApi<{ id: string; scopeKey: string; action: string; reason: string | null; by: string | null; createdAt: string }[]>(`/api/month-close/history?ym=${ym}`),
  })
  // a branch also shows what happened to the whole company: that closes it too
  const rows = (data ?? []).filter((e) => e.scopeKey === 'ALL' || e.scopeKey === campusId)
  if (error) return <p className="mt-2 text-xs text-rose-600">{error.message}</p>
  if (isLoading) return <Loader2 className="mt-2 h-4 w-4 animate-spin text-slate-400" />
  if (!rows.length) return <p className="mt-2 text-xs text-slate-500">{L('Nothing recorded for this month yet.', 'لسه مفيش حاجة متسجّلة للشهر ده.')}</p>
  return (
    <ul className="mt-2 space-y-1 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-700">
      {rows.map((e) => (
        <li key={e.id}>
          <b>{e.action === 'REOPEN' ? L('Reopened', 'اتفتح') : e.action === 'AUTO_LOCK' ? L('Closed automatically', 'اتقفل تلقائي') : L('Closed', 'اتقفل')}</b>
          {' '}{fmt(e.createdAt, ar)}{e.by ? ` · ${e.by}` : ''}{campusId && e.scopeKey === 'ALL' ? ` · ${L('whole company', 'الشركة كلها')}` : ''}{e.reason ? ` · ${e.reason}` : ''}
        </li>
      ))}
    </ul>
  )
}

export default function MonthClosePage() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const [tab, setTab] = useUrlTab()
  const { data, isLoading, error } = useQuery({ queryKey: ['month-close'], queryFn: () => fetchApi<ListData>('/api/month-close?months=12') })
  const [scopeIdx, setScopeIdx] = useState(0)
  const [open, setOpen] = useState<{ ym: string; kind: 'close' | 'reopen' | 'history' } | null>(null)
  const scope = data?.scopes[scopeIdx] ?? data?.scopes[0]
  const rows = (data?.rows ?? []).filter((r) => scope && r.campusId === scope.campusId)
  const done = () => { setOpen(null); ['month-close', 'month-close-pending', 'month-close-history', 'today-tasks'].forEach((k) => qc.invalidateQueries({ queryKey: [k] })) }

  return (
    <div className="space-y-5">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><CalendarCheck className="h-7 w-7 text-indigo-600" /> {L('Month close', 'قفل الشهر المالي')}</h1>
        <p className="mt-1 text-sm text-slate-500">{L('Close a finished month so its numbers never change, and keep its monthly financial report.', 'اقفل الشهر اللي خلص عشان أرقامه متتغيرش، واحتفظ بالتقرير المالي الشهري بتاعه.')}</p>
      </div>
      {error && <p className="text-sm text-rose-600">{(error as Error).message}</p>}
      <Tabs value={tab ?? 'months'} onValueChange={setTab}>
        <TabsList>
          <TabsTrigger value="months">{L('Months', 'الشهور')}</TabsTrigger>
          {data?.can.settings && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>

        <TabsContent value="months" className="mt-4 space-y-3">
          {isLoading && <Loader2 className="h-5 w-5 animate-spin text-slate-400" />}
          {data && data.scopes.length > 1 && (
            <select aria-label={L('Company or branch', 'الشركة أو الفرع')} className="h-9 rounded-md border px-2 text-sm" value={scopeIdx} onChange={(e) => { setScopeIdx(Number(e.target.value)); setOpen(null) }}>
              {data.scopes.map((s, i) => <option key={s.campusId ?? 'ALL'} value={i}>{scopeName(s)}</option>)}
            </select>
          )}
          {data && scope && (
            <p className="text-xs text-slate-500">{L('The current month is not finished yet; it shows here once it ends.', 'الشهر الحالي لسه ماخلصش، وهيظهر هنا لما يخلص.')}</p>
          )}
          {data && scope && !rows.length && <p className="py-6 text-center text-sm text-slate-500">{L('No finished month with activity yet.', 'لسه مفيش شهر خلص وفيه شغل.')}</p>}
          {data && scope && rows.length > 0 && (
            <Card><CardContent className="divide-y p-0">
              {rows.map((r) => (
                <div key={r.ym} className="p-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-slate-900">{monthName(r.ym, ar ? 'ar' : 'en')} <span className="ms-2 align-middle"><StatusBadge r={r} /></span></p>
                      {r.status === 'LOCKED' && <p className="text-xs text-slate-500">{L('Closed', 'اتقفل')} {fmt(r.lockedAt, ar)}{r.lockedBy ? ` · ${r.lockedBy}` : ''}</p>}
                      {r.status === 'OPEN' && r.reopenReason && <p className="text-xs text-amber-700">{L('Reopened', 'اتفتح')} {fmt(r.reopenedAt, ar)}: {r.reopenReason}</p>}
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {r.status !== 'NONE' && <Button size="sm" variant="ghost" aria-expanded={open?.ym === r.ym && open.kind === 'history'} onClick={() => setOpen(open?.ym === r.ym && open.kind === 'history' ? null : { ym: r.ym, kind: 'history' })}>{L('History', 'السجل')}</Button>}
                      <Link href={`/reports/month/${r.ym}${scope.campusId ? `?campusId=${scope.campusId}` : ''}`} target="_blank">
                        <Button size="sm" variant="outline"><FileText className="me-1 h-4 w-4" />{L('Monthly report', 'التقرير الشهري')}</Button>
                      </Link>
                      {data.can.close && r.status !== 'LOCKED' && <Button size="sm" onClick={() => setOpen({ ym: r.ym, kind: 'close' })}><Lock className="me-1 h-4 w-4" />{L('Check & close', 'راجع واقفل')}</Button>}
                      {data.can.reopen && r.status === 'LOCKED' && !r.byCompany && <Button size="sm" variant="outline" onClick={() => setOpen({ ym: r.ym, kind: 'reopen' })}><LockOpen className="me-1 h-4 w-4" />{L('Reopen', 'افتح')}</Button>}
                    </div>
                  </div>
                  {open?.ym === r.ym && open.kind === 'close' && <ClosePanel key={r.scopeKey} ym={r.ym} scope={scope} onDone={done} onBranch={(id) => { const i = data.scopes.findIndex((s) => s.campusId === id); if (i >= 0) { setScopeIdx(i); setOpen({ ym: r.ym, kind: 'close' }) } }} />}
                  {open?.ym === r.ym && open.kind === 'reopen' && <ReopenPanel ym={r.ym} scope={scope} onDone={done} />}
                  {open?.ym === r.ym && open.kind === 'history' && <MonthHistory ym={r.ym} campusId={scope.campusId} />}
                </div>
              ))}
            </CardContent></Card>
          )}
          {data?.scopes.some((s) => s.campusId === null) && scope?.campusId && (
            <p className="text-xs text-slate-500">{L('A month closed for the whole company is closed for every branch too; reopen it from "Whole company".', 'الشهر المقفول للشركة كلها مقفول لكل الفروع؛ افتحه من «الشركة كلها».')}</p>
          )}
        </TabsContent>

        {data?.can.settings && (
          <TabsContent value="settings" className="mt-4"><SettingsTab s={data.settings} canSave={data.can.settings} /></TabsContent>
        )}
      </Tabs>
    </div>
  )
}
