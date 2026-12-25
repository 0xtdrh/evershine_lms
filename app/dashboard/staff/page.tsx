'use client'

/**
 * Staff overhaul piece أ (owner 4/12) — every staff member in one list: title (colour), role, places, status, last sign-in,
 * two-step, running temporary permissions. Filters: title, role, branch, status. «New staff» for office roles + accountant
 * (Super Admin); instructors are added from the instructors page (their profile has more fields).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { FilterBar } from '@/components/ui/filter-bar'
import { ListEmpty } from '@/components/ui/list-empty'
import { ICONS } from '@/lib/ui/icons'
import { Thumb } from '@/components/ui/thumb'
import { useUrlTab } from '@/hooks/use-url-tab'
import { Hiring } from '@/components/staff/Hiring'
import { Structure, WhatStops } from '@/components/staff/TeamViews'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import Link from 'next/link'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound, ShieldCheck, UserPlus, Users } from 'lucide-react'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { StillNeeded } from '@/components/ui/still-needed'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { roleName } from '@/lib/admin/permission-labels'

type Title = { id: string; nameEn: string; nameAr: string; color: string | null }
type S = { id: string; name: string; email: string; role: string; title: Title | null; photo: string | null; status: 'ACTIVE' | 'STOPPED' | 'ON_LEAVE'; lastLogin: string | null; twoStep: boolean; allPlaces: boolean; places: { id: string; name: string }[]; temporaryGrants: number; manager: { id: string; name: string } | null }
type Campus = { id: string; name: string }
const ROLES = ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']
const STATUS: Record<S['status'], [string, string, string]> = { ACTIVE: ['Working', 'شغّال', 'bg-emerald-100 text-emerald-800'], ON_LEAVE: ['On leave', 'أجازة', 'bg-amber-100 text-amber-800'], STOPPED: ['Stopped', 'موقوف', 'bg-slate-200 text-slate-600'] }
const ago = (d: string | null) => {
  if (!d) return L('never', 'ولا مرة')
  const days = Math.floor((Date.now() - new Date(d).getTime()) / 86_400_000)
  return days <= 0 ? L('today', 'النهارده') : days === 1 ? L('yesterday', 'امبارح') : L(`${days} days ago`, `من ${arCount(days, AR_NOUN.day)}`)
}
const blank = { firstName: '', lastName: '', email: '', password: '', phoneNumber: '', role: 'SECRETARY', campusId: '', titleId: '' }

export default function StaffPage() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const [view, setView] = useUrlTab()
  const { data: session, status: sstatus } = useSession()
  const sa = session?.user?.role === 'SUPER_ADMIN'
  const { can, ready } = useMyPermissions()
  const allowed = sa || can('users', 'read')
  // S319: the same filter bar as every list; the choice lives in the link (saved filters, «back» keeps it)
  const [f, setFv, resetF] = useUrlFilters({ q: '', role: '', titleId: '', campusId: '', status: 'ACTIVE' })
  const [form, setForm] = useState<typeof blank | null>(null)
  const qs = new URLSearchParams(Object.entries(f).filter(([, v]) => v)).toString()
  const { data: rows, isLoading, isError, refetch } = useQuery({ queryKey: ['staff', qs], queryFn: () => fetchApi<S[]>(`/api/staff?${qs}`), enabled: allowed })
  const { data: titles } = useQuery({ queryKey: ['job-titles'], queryFn: () => fetchApi<(Title & { baseRole: string; isActive: boolean })[]>('/api/job-titles'), enabled: sa })
  const { data: campuses } = useQuery({ queryKey: ['staff-campuses'], queryFn: () => fetchPaginatedApi<Campus>('/api/campuses?limit=100'), enabled: allowed })

  const create = useMutation({
    mutationFn: async () => {
      const v = form!
      const body = v.role === 'ACCOUNTANT'
        ? { firstName: v.firstName, lastName: v.lastName, email: v.email, password: v.password, phoneNumber: v.phoneNumber, campusId: v.campusId || 'ALL', mustChangePassword: true }
        : { firstName: v.firstName, lastName: v.lastName, email: v.email, password: v.password, role: v.role, campusId: v.campusId || undefined, mustChangePassword: true }
      const out = await fetchApi<{ userId: string }>(v.role === 'ACCOUNTANT' ? '/api/users/create-accountant' : '/api/users/create-admin', { method: 'POST', body: JSON.stringify(body) })
      if (v.titleId) await fetchApi(`/api/users/${out.userId}/job-title`, { method: 'PUT', body: JSON.stringify({ titleId: v.titleId }) })
      return out
    },
    onSuccess: () => { notify.success(L('Account made — they change the password at the first sign-in', 'الحساب اتعمل — هيغيّر الباسورد أول ما يدخل')); setForm(null); qc.invalidateQueries({ queryKey: ['staff'] }) },
    onError: (e: Error) => notify.error(e.message),
  })

  if (sstatus !== 'loading' && ready && !allowed) return <AccessDenied title={L('Staff', 'الموظفين')} message={L('You cannot see the staff list.', 'مش مسموح لك تشوف قايمة الموظفين.')} />
  const list = rows ?? []
  const counts = { all: list.length, twoStep: list.filter((r) => r.twoStep).length, temp: list.filter((r) => r.temporaryGrants > 0).length }
  const formTitles = (titles ?? []).filter((t) => t.isActive && form && t.baseRole === form.role)

  return (
    <PageFrame width="max-w-6xl" phoneBar={sa}>
      <PageHeader
        icon={ICONS.staff}
        title={L('Staff', 'الموظفين')}
        help={L('Everyone who works here, in one list. Open a person to see what they can do and why.', 'كل اللي بيشتغلوا هنا في قايمة واحدة. افتح أي موظف تشوف يقدر يعمل إيه وليه.')}
        primary={{ label: L('New staff', 'موظف جديد'), icon: UserPlus, hidden: !sa, onClick: () => setForm(blank) }}
        more={sa ? [{ label: L('Job titles', 'المسمّيات'), href: '/dashboard/admin/job-titles' }, { label: L('Easy permissions', 'الصلاحيات السهلة'), href: '/dashboard/admin/access' }] : []}
      />
      <div className="flex flex-wrap gap-2" role="tablist" data-testid="team-views">
        {([['list', L('Everyone', 'الكل')], ['structure', L('Who manages whom', 'مين مدير مين')], ...(can('staff_applications', 'read') ? [['hiring', L('Candidates', 'المتقدمين')]] : []), ...(can('account_management', 'update') ? [['stops', L('If someone is away', 'لو فلان غاب')]] : [])] as [string, string][]).map(([k, t]) => (
          <button key={k} type="button" role="tab" aria-selected={(view ?? 'list') === k} onClick={() => setView(k)} className={`min-h-11 rounded-full border px-4 text-sm font-semibold ${(view ?? 'list') === k ? 'border-sky-600 bg-sky-50 text-sky-800' : 'border-slate-200 bg-white text-slate-700'}`}>{t}</button>
        ))}
      </div>
      {view === 'hiring' && can('staff_applications', 'read') && <Hiring />}
      {view === 'structure' && <Structure />}
      {view === 'stops' && can('account_management', 'update') && <WhatStops />}
      {(view ?? 'list') === 'list' && <>
      <ScreenNumbers screen="staff" />
      <AttentionLine screen="staff" />

      {form && (
        <section className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2" data-testid="staff-form">
          <label className="text-sm text-slate-600 sm:col-span-2">{L('Role', 'الدور')}
            <select className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value, titleId: '' })}>
              {ROLES.map((r) => <option key={r} value={r}>{roleName(r, ar)}</option>)}
            </select>
          </label>
          {form.role === 'TEACHER' ? (
            <p className="rounded-xl bg-indigo-50 p-3 text-sm text-indigo-900 sm:col-span-2">{L('Instructors have more details (qualifications, pay). Add them from the instructors page; they show up here at once.', 'المدرب ليه تفاصيل أكتر (المؤهلات والأجر). ضيفه من صفحة المدربين، وهيظهر هنا على طول.')} <Link className="font-semibold underline" href="/dashboard/teachers">{L('Open instructors', 'افتح المدربين')}</Link></p>
          ) : (
            <>
              <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('First name', 'الاسم الأول')} value={form.firstName} onChange={(e) => setForm({ ...form, firstName: e.target.value })} />
              <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Last name', 'اسم العيلة')} value={form.lastName} onChange={(e) => setForm({ ...form, lastName: e.target.value })} />
              <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" type="email" placeholder={L('E-mail (sign-in)', 'الإيميل (للدخول)')} value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
              <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" type="password" autoComplete="new-password" placeholder={L('Temporary password (10+ letters and numbers)', 'باسورد مؤقت (10 حروف وأرقام أو أكتر)')} value={form.password} onChange={(e) => setForm({ ...form, password: e.target.value })} />
              {form.role === 'ACCOUNTANT' && <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Mobile', 'الموبايل')} value={form.phoneNumber} onChange={(e) => setForm({ ...form, phoneNumber: e.target.value })} />}
              <select className="h-11 rounded-xl border border-slate-200 px-3 text-sm" value={form.campusId} onChange={(e) => setForm({ ...form, campusId: e.target.value })}>
                <option value="">{form.role === 'ACCOUNTANT' ? L('All branches', 'كل الفروع') : L('Branch…', 'الفرع…')}</option>
                {(campuses?.data ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
              </select>
              {formTitles.length > 0 && (
                <select className="h-11 rounded-xl border border-slate-200 px-3 text-sm" value={form.titleId} onChange={(e) => setForm({ ...form, titleId: e.target.value })}>
                  <option value="">{L('Job title (optional)', 'المسمّى الوظيفي (اختياري)')}</option>
                  {formTitles.map((t) => <option key={t.id} value={t.id}>{ar ? t.nameAr : t.nameEn}</option>)}
                </select>
              )}
              <p className="text-xs text-slate-500 sm:col-span-2">{L('Give the password in person. They must change it at the first sign-in; it is never sent in a message.', 'سلّم الباسورد بنفسك. هيغيّره إجباري أول ما يدخل، ومش بيتبعت في أي رسالة.')}</p>
              <div className="sm:col-span-2"><StillNeeded items={[
                !form.firstName && L('first name', 'الاسم الأول'), !form.lastName && L('last name', 'اسم العيلة'), !form.email && L('e-mail', 'الإيميل'),
                form.password.length < 10 && L('a password of 10 characters or more', 'باسورد 10 حروف أو أكتر'),
                form.role !== 'ACCOUNTANT' && form.role !== 'SUPER_ADMIN' && !form.campusId && L('branch', 'الفرع'),
                form.role === 'ACCOUNTANT' && form.phoneNumber.length < 7 && L('mobile', 'الموبايل'),
              ]} /></div>
              <div className="flex gap-2 sm:col-span-2">
                <button type="button" disabled={create.isPending || !form.firstName || !form.lastName || !form.email || form.password.length < 10 || (form.role !== 'ACCOUNTANT' && form.role !== 'SUPER_ADMIN' && !form.campusId) || (form.role === 'ACCOUNTANT' && form.phoneNumber.length < 7)} onClick={() => create.mutate()} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{L('Make the account', 'اعمل الحساب')}</button>
                <button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm">{L('Cancel', 'إلغاء')}</button>
              </div>
            </>
          )}
        </section>
      )}

      <FilterBar
        search={{ value: f.q, onChange: (v) => setFv({ q: v }), placeholder: L('Search name, e-mail, mobile, title…', 'دوّر بالاسم أو الإيميل أو الموبايل أو المسمّى…') }}
        quick={(['ACTIVE', 'ON_LEAVE', 'STOPPED'] as const).map((st) => ({ key: st, label: L(STATUS[st][0], STATUS[st][1]), active: f.status === st, onClick: () => setFv({ status: f.status === st ? 'ALL' : st }) }))}
        fields={[
          { key: 'role', label: L('Role', 'الدور'), value: f.role, onChange: (v) => setFv({ role: v }), allLabel: L('Every role', 'كل الأدوار'), options: ROLES.filter((r) => sa || r !== 'SUPER_ADMIN').map((r) => ({ value: r, label: roleName(r, ar) })) },
          { key: 'campusId', label: L('Branch', 'الفرع'), value: f.campusId, onChange: (v) => setFv({ campusId: v }), allLabel: L('Every branch', 'كل الفروع'), options: (campuses?.data ?? []).map((c) => ({ value: c.id, label: c.name })) },
          ...(sa && (titles ?? []).length > 0 ? [{ key: 'titleId', label: L('Title', 'المسمّى'), value: f.titleId, onChange: (v: string) => setFv({ titleId: v }), allLabel: L('Every title', 'كل المسمّيات'), options: (titles ?? []).map((t) => ({ value: t.id, label: ar ? t.nameAr : t.nameEn })) }] : []),
        ]}
        active={[f.role, f.campusId, f.titleId].filter(Boolean).length + (f.status !== 'ACTIVE' ? 1 : 0)}
        onReset={() => resetF()}
      />
      <p className="text-xs text-slate-500">{L(`${counts.all} staff · ${counts.twoStep} with two-step sign-in · ${counts.temp} with a temporary permission`, `${counts.all} موظف · ${counts.twoStep} بالدخول بخطوتين · ${counts.temp} معاهم صلاحية مؤقتة`)}</p>

      <div className="space-y-2" data-testid="staff-list">
        {isLoading && <p className="py-6 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
        {!isLoading && list.length === 0 && <ListEmpty failed={isError} onRetry={() => { void refetch() }} compact icon={ICONS.staff} title={L('Nobody here', 'مفيش حد هنا')} filtered={[f.q, f.role, f.titleId, f.campusId].some(Boolean) || f.status !== 'ACTIVE'}
          onClear={() => resetF()}
          hint={L('Add the first staff account.', 'ضيف أول حساب موظف.')} action={sa ? { label: L('New staff', 'موظف جديد'), onClick: () => setForm(blank), icon: UserPlus } : null} />}
        {list.map((r) => (
          <Link key={r.id} href={`/dashboard/staff/${r.id}`} className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm hover:border-indigo-300">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-sm font-bold text-slate-600">
              {r.photo ? <Thumb src={r.photo} size={56} alt="" className="h-full w-full object-cover" /> : r.name.slice(0, 1)}
            </div>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-2 font-semibold text-slate-900">{r.name}
                {r.title && <span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ backgroundColor: r.title.color ?? '#64748b' }}>{ar ? r.title.nameAr : r.title.nameEn}</span>}
                <span className="text-xs font-normal text-slate-500">{roleName(r.role, ar)}</span>
              </p>
              <p className="truncate text-xs text-slate-500">{r.allPlaces ? L('All branches', 'كل الفروع') : r.places.map((p) => p.name).join('، ') || L('No branch', 'من غير فرع')}{r.manager?.name ? ` · ${L('manager', 'مديره')}: ${r.manager.name}` : ''}</p>
            </div>
            <div className="flex flex-wrap items-center gap-2 text-xs">
              {r.twoStep && <span title={L('Two-step sign-in', 'دخول بخطوتين')} className="text-emerald-700"><ShieldCheck className="h-4 w-4" /></span>}
              {r.temporaryGrants > 0 && <span title={L('Temporary permission running', 'صلاحية مؤقتة شغّالة')} className="flex items-center gap-0.5 text-indigo-700"><KeyRound className="h-4 w-4" />{r.temporaryGrants}</span>}
              <span className="text-slate-500">{L('last in', 'آخر دخول')} {ago(r.lastLogin)}</span>
              <span className={`rounded-full px-2 py-0.5 font-semibold ${STATUS[r.status][2]}`}>{L(STATUS[r.status][0], STATUS[r.status][1])}</span>
            </div>
          </Link>
        ))}
      </div>
      </>}
    </PageFrame>
  )
}
