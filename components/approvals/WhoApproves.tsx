'use client'

/** S2799: the owner's one choice — «I approve» or «the branch manager up to these numbers» — above the detailed table. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, send } from '@/components/payroll/shared'
import { KIND_INFO, LIMIT_KINDS, type LimitKind } from '@/lib/approvals/rules'
import type { Mode, ModeInput } from '@/lib/approvals/mode'

type State = Omit<ModeInput, 'mode'> & { mode: Mode | null; on: boolean }
export function WhoApproves() {
  const qc = useQueryClient(), sa = useSession().data?.user?.role === 'SUPER_ADMIN'
  const { data } = useQuery({ queryKey: ['approval-mode'], queryFn: () => fetchApi<State>('/api/approvals/mode'), enabled: sa })
  const [edit, setEdit] = useState<Partial<Record<LimitKind | 'expenseFrom' | 'weeklyFrom', string>> & { mode?: Mode; expenses?: boolean }>({})
  if (!sa || !data) return null
  const mode = edit.mode ?? data.mode, expenses = edit.expenses ?? (data.mode === 'BRANCH' || edit.mode !== 'BRANCH' ? data.expenses : true)
  const amount = (k: LimitKind) => edit[k] ?? String(data.amounts[k]), wait = (k: 'expenseFrom' | 'weeklyFrom') => edit[k] ?? String(data[k])
  const save = async () => {
    const body = { mode, amounts: Object.fromEntries(LIMIT_KINDS.map((k) => [k, Number(amount(k) || 0)])), expenses, expenseFrom: Number(wait('expenseFrom') || 0), weeklyFrom: Number(wait('weeklyFrom') || 0) }
    if (await send('/api/approvals/mode', 'PUT', body)) { setEdit({}); void qc.invalidateQueries() }
  }
  const number = (label: string, value: string, set: (v: string) => void, hint?: string) => <Field label={label} hint={hint}><Input className="h-11 bg-white" inputMode="decimal" value={value} onChange={(e) => set(e.target.value.replace(/[^\d.]/g, ''))} /></Field>
  const choice = (m: Mode, title: string, text: string) => (
    <button type="button" role="radio" aria-checked={mode === m} onClick={() => setEdit({ ...edit, mode: m })} className={`w-full rounded-xl border p-3 text-start ${mode === m ? 'border-indigo-600 bg-indigo-50' : 'border-slate-200 bg-white'}`}>
      <span className="block font-semibold text-slate-900">{title}</span><span className="text-sm text-slate-600">{text}</span>
    </button>
  )
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="who-approves">
      <div className="flex flex-wrap items-start justify-between gap-2"><h2 className="font-bold text-slate-900">{L('Who approves the money?', 'مين بيوافق على الفلوس؟')}</h2><Link href="/dashboard/approvals" className="text-sm font-medium text-indigo-700">{L('What is waiting now', 'اللي مستني دلوقتي')}</Link></div>
      <div role="radiogroup" aria-label={L('Who approves the money?', 'مين بيوافق على الفلوس؟')} className="grid gap-2 sm:grid-cols-2">
        {choice('OWNER', L('Me', 'أنا'), L('Every request that waits comes to you.', 'أي طلب مستني موافقة بييجي لك إنت.'))}
        {choice('BRANCH', L('The branch manager', 'مدير الفرع'), L('He decides up to your numbers. Anything bigger comes to you.', 'بيقرر لحد الأرقام اللي تكتبها، والأكبر منها بييجي لك.'))}
      </div>
      {mode === 'BRANCH' && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          <p className="text-sm font-semibold text-slate-800">{L('He approves alone up to', 'يوافق لوحده لحد')}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">{LIMIT_KINDS.map((k) => <div key={k}>{number(`${L(KIND_INFO[k].en, KIND_INFO[k].ar)} (${KIND_INFO[k].unit === '%' ? '%' : L('EGP', 'ج.م')})`, amount(k), (v) => setEdit({ ...edit, [k]: v }))}</div>)}</div>
          <label className="flex min-h-11 items-center gap-2 text-sm text-slate-800"><input type="checkbox" className="h-5 w-5" checked={expenses} onChange={(e) => setEdit({ ...edit, expenses: e.target.checked })} />{L('He sees and approves his branch’s expenses', 'يشوف مصاريف فرعه ويوافق عليها')}</label>
        </div>
      )}
      <div className="grid grid-cols-2 gap-2">
        {number(L('An expense waits from (EGP)', 'المصروف يستنى موافقة من (ج.م)'), wait('expenseFrom'), (v) => setEdit({ ...edit, expenseFrom: v }), L('Smaller ones are recorded at once. 0 = off.', 'الأقل منه بيتسجل على طول. 0 = مقفول.'))}
        {number(L('One person’s total in 7 days (EGP)', 'مجموع الشخص في 7 أيام (ج.م)'), wait('weeklyFrom'), (v) => setEdit({ ...edit, weeklyFrom: v }), L('Above it, even small ones wait. 0 = off.', 'لو عدّاه، حتى الصغير يستنى. 0 = مقفول.'))}
      </div>
      <Button className="h-11" onClick={save} disabled={!mode || !Object.keys(edit).length}>{L('Save', 'احفظ')}</Button>
      {!data.mode && <p className="text-xs text-slate-500">{L('Nothing chosen yet: today every manager approves with no limit, except what you wrote in the table below.', 'لسه ماخترتش: دلوقتي كل مدير بيوافق من غير حد، إلا اللي كتبته في الجدول اللي تحت.')}</p>}
    </section>
  )
}
