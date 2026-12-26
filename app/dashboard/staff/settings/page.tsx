'use client'

/** S2683 + S2731: how much each job may approve alone, and the leave days of a year. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { SlidersHorizontal } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { dayName } from '@/lib/i18n/client'
import { statusName } from '@/lib/i18n/status'
import { roleName } from '@/lib/admin/permission-labels'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Field, send } from '@/components/payroll/shared'
import { KIND_INFO, LIMIT_KINDS, type LimitKind, type LimitTable } from '@/lib/approvals/rules'
import { WhoApproves } from '@/components/approvals/WhoApproves'
import { LEAVE_TYPES, type LeaveSettings } from '@/lib/leaves/balance-rules'

const ROLES = ['ADMIN', 'BRANCH_MANAGER', 'ACCOUNTANT', 'SECRETARY']
type Title = { id: string; nameEn: string; nameAr: string; isActive: boolean }

export default function StaffSettingsPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  if (ready && !can('account_management', 'update')) return <AccessDenied />
  return (
    <PageFrame width="max-w-5xl">
      <PageHeader icon={SlidersHorizontal} title={L('Approval limits and leaves', 'حدود الموافقة والإجازات')} help={L('Who may say yes to how much alone, and how many leave days a year.', 'مين يوافق لوحده لحد كام، وكام يوم إجازة في السنة.')} />
      <WhoApproves /><Limits /><Leaves />
    </PageFrame>
  )
}

function Limits() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const sa = useSession().data?.user?.role === 'SUPER_ADMIN'
  const { data } = useQuery({ queryKey: ['approval-limits'], queryFn: () => fetchApi<LimitTable>('/api/staff/limits') })
  const { data: titles } = useQuery({ queryKey: ['job-titles'], queryFn: () => fetchApi<Title[]>('/api/job-titles'), enabled: sa })
  const [edit, setEdit] = useState<Record<string, string>>({})
  if (!data) return null
  const rows = [...ROLES.map((r) => ({ key: r, name: roleName(r, ar) })), ...(titles ?? []).filter((t) => t.isActive).map((t) => ({ key: `T:${t.id}`, name: ar ? t.nameAr : t.nameEn }))]
  const val = (row: string, k: LimitKind) => edit[`${row}|${k}`] ?? (data[row]?.[k] ?? '').toString()
  const save = async () => {
    const out: LimitTable = {}
    for (const r of rows) for (const k of LIMIT_KINDS) { const v = val(r.key, k).trim(); if (v !== '') out[r.key] = { ...out[r.key], [k]: Number(v) } }
    if (await send('/api/staff/limits', 'PUT', out)) { setEdit({}); void qc.invalidateQueries({ queryKey: ['approval-limits'] }) }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="limits">
      <div><h2 className="font-bold text-slate-900">{L('A number for one role or job title', 'رقم خاص لدور أو مسمّى')}</h2><p className="text-sm text-slate-600">{L('Empty = no limit. Above it, the request goes to the direct manager. A job title wins over the role.', 'فاضي = من غير حد. اللي فوقه بيروح لمديره المباشر. المسمّى الوظيفي أقوى من الدور.')}</p></div>
      <details><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-indigo-700">{L('Open the table', 'افتح الجدول')}</summary>
      <div className="space-y-3">{rows.map((r) => (
        <fieldset key={r.key} className="rounded-xl bg-slate-50 p-3"><legend className="px-1 text-sm font-semibold text-slate-800">{r.name}</legend>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">{LIMIT_KINDS.map((k) => <Field key={k} label={`${L(KIND_INFO[k].en, KIND_INFO[k].ar)} (${KIND_INFO[k].unit === '%' ? '%' : L('EGP', 'ج.م')})`}><Input className="h-11 bg-white" inputMode="decimal" disabled={!sa} placeholder={L('no limit', 'من غير حد')} value={val(r.key, k)} onChange={(e) => setEdit({ ...edit, [`${r.key}|${k}`]: e.target.value })} /></Field>)}</div></fieldset>))}</div>
      </details>
      {sa ? <Button className="h-11" onClick={save} disabled={!Object.keys(edit).length}>{L('Save the limits', 'احفظ الحدود')}</Button> : <p className="text-sm text-slate-600">{L('Only the owner changes them.', 'المالك بس بيغيّرها.')}</p>}
    </section>
  )
}

function Leaves() {
  useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['leave-settings'], queryFn: () => fetchApi<LeaveSettings>('/api/leaves/settings') })
  const [edit, setEdit] = useState<LeaveSettings | null>(null)
  if (!data) return null
  const v = edit ?? data, may = can('platform_settings', 'update')
  const chip = (on: boolean, text: string, press: () => void, key: string) => <button key={key} type="button" disabled={!may} aria-pressed={on} onClick={press} className={`min-h-11 rounded-full border px-3 text-sm ${on ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-700'}`}>{text}</button>
  const flip = <T,>(list: T[], x: T) => (list.includes(x) ? list.filter((y) => y !== x) : [...list, x])
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <h2 className="font-bold text-slate-900">{L('Leave balance', 'رصيد الإجازات')}</h2>
      <div className="max-w-40"><Field label={L('Days a year', 'كام يوم في السنة')} hint={L('A person can have his own number in his papers.', 'وممكن رقم خاص لموظف من ورقه.')}><Input className="h-11" inputMode="numeric" disabled={!may} value={v.yearDays} onChange={(e) => setEdit({ ...v, yearDays: Number(e.target.value.replace(/\D/g, '')) || 0 })} /></Field></div>
      <div><p className="mb-1 text-xs text-slate-600">{L('Weekly days off (never taken from the balance)', 'أيام الراحة الأسبوعية (مابتتخصمش)')}</p><div className="flex flex-wrap gap-2">{[6, 0, 1, 2, 3, 4, 5].map((d) => chip(v.offDays.includes(d), dayName(d), () => setEdit({ ...v, offDays: flip(v.offDays, d) }), String(d)))}</div></div>
      <div><p className="mb-1 text-xs text-slate-600">{L('Which leaves use the balance', 'أنهي إجازات بتتخصم من الرصيد')}</p><div className="flex flex-wrap gap-2">{LEAVE_TYPES.map((t) => chip(v.counted.includes(t), statusName(t), () => setEdit({ ...v, counted: flip(v.counted, t) }), t))}</div></div>
      {may && <Button className="h-11" disabled={!edit} onClick={async () => { if (await send('/api/leaves/settings', 'PUT', v)) { setEdit(null); void qc.invalidateQueries({ queryKey: ['leave-settings'] }) } }}>{L('Save', 'احفظ')}</Button>}
    </section>
  )
}
