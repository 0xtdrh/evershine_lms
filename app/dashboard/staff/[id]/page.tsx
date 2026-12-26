'use client'

/**
 * Staff overhaul piece أ (owner 4/12) — one staff member: details, title, places, direct manager (S309), what they can do and
 * WHERE each permission comes from, last activity, and the buttons: stop / activate, sign out everywhere, reset password
 * (credential management), change title (Super Admin), end of service (S307: one button with hand-over).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import Link from 'next/link'
import { use, useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, LogOut, Power, ShieldCheck, UserMinus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { actionName, categoryName, resourceName, roleName } from '@/lib/admin/permission-labels'
import { leftBehind, SOURCE_LABEL, type Source } from '@/lib/staff/rules'
import { auditLine } from '@/lib/audit/labels'
import { DateInput } from '@/components/ui/date-input'
import { cairoToday } from '@/lib/dates/cairo'
import { ExitSheet, GroupPicker } from '@/components/staff/Leaving'
import type { GroupTo } from '@/lib/staff/handover'
import { useUrlTab } from '@/hooks/use-url-tab'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PayPart, TimePart, WorkPart } from '@/components/staff/PartPanels'
import { OnboardingPanel, StaffFilePanel } from '@/components/staff/StaffHrPanels'

type Perm = { resource: string; category: string; actions: { action: string; allowed: boolean; from: Source }[] }
type P = {
  id: string; name: string; email: string; role: string; photo: string | null; createdAt: string; status: 'ACTIVE' | 'STOPPED' | 'ON_LEAVE'
  lastLogin: string | null; twoStep: boolean; title: { id: string; nameEn: string; nameAr: string; color: string | null; isActive: boolean } | null
  manager: { id: string; name: string } | null; reports: { id: string; name: string; role: string }[]
  primaryPlace: { id: string; name: string } | null; extraPlaces: { id: string; name: string }[]; allPlaces: boolean; teacherId: string | null
  handover: { openTasks: number; crmOwned: number; groups: number }
  inHands: { kits: string[]; slips: { month: string; net: number | null; status: string }[]; covers: number; complaints: number }
  lastDay: { day: string; reason: string } | null
  permissions: { role: string; title: { nameAr: string; nameEn: string } | null; titleIgnored: boolean; table: Perm[] } | null
  activity: { id: string; action: string; entityType: string; timestamp: string }[]
}
type S = { id: string; name: string; role: string; status: string }
type T = { id: string; nameEn: string; nameAr: string; baseRole: string; isActive: boolean }
const SRC_TONE: Record<Source, string> = { SUPER_ADMIN: 'bg-slate-900 text-white', TEMPORARY: 'bg-indigo-100 text-indigo-800', PERSON: 'bg-fuchsia-100 text-fuchsia-800', PLACE: 'bg-sky-100 text-sky-800', TITLE: 'bg-violet-100 text-violet-800', ROLE_PAGE: 'bg-amber-100 text-amber-800', CODE: 'bg-slate-100 text-slate-600' }
const fmt = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' })

/** «Still with them: 1 running group, 2 tasks» — '' when nothing stays. */
const leftText = (l: ReturnType<typeof leftBehind>) => {
  if (!l) return ''
  const en = [l.groups && `${l.groups} running group(s)`, l.tasks && `${l.tasks} open task(s)`, l.crm && `${l.crm} CRM contact(s)`].filter(Boolean).join(', ')
  const arabic = [l.groups && `${arCount(l.groups, AR_NOUN.group)} شغّال`, l.tasks && arCount(l.tasks, AR_NOUN.task), l.crm && `${l.crm} من عملاء المتابعة`].filter(Boolean).join('، ')
  return ` ${L(`Still with them and nobody takes over: ${en}.`, `لسه معاه ومحدش هيستلم: ${arabic}.`)}`
}

/** S2678: what the person still holds, one line each ([] = nothing). */
const heldLines = (h: P['inHands']): string[] => [
  h.kits.length > 0 && L(`Kits to take back: ${h.kits.join(', ')}`, `كيتات ترجع منه: ${h.kits.join('، ')}`),
  h.slips.length > 0 && L(`Salary slips not paid yet: ${h.slips.map((s) => `${s.month}${s.net == null ? '' : ` (${s.net} EGP)`}`).join(', ')}`, `قسايم مرتب لسه مااتدفعتش: ${h.slips.map((s) => `${s.month}${s.net == null ? '' : ` (${s.net} ج.م)`}`).join('، ')}`),
  h.covers > 0 && L(`${h.covers} session(s) they promised to cover will need another substitute`, `${arCount(h.covers, AR_NOUN.session)} كان هيغطيها مكان حد، وهتحتاج بديل تاني`),
  h.complaints > 0 && L(`Open complaints they answer: ${h.complaints}`, `شكاوى مفتوحة هو المسؤول عنها: ${h.complaints}`),
].filter((x): x is string => !!x)

export default function StaffProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data: session } = useSession()
  const sa = session?.user?.role === 'SUPER_ADMIN'
  const { can } = useMyPermissions()
  const canAct = sa || can('account_management', 'update')
  const [onlyFrom, setOnlyFrom] = useState<'ALL' | 'SPECIAL'>('SPECIAL')
  const [ending, setEnding] = useState(false)
  const [tab, setTab] = useUrlTab()
  const [end, setEnd] = useState({ reason: '', handTo: '', moveTasks: true, moveCrm: true, moveGroups: false, lastDay: '', groups: [] as GroupTo[], goAhead: false })

  const { data: p, error } = useQuery({ queryKey: ['staff-one', id], queryFn: () => fetchApi<P>(`/api/staff/${id}`) })
  const { data: others } = useQuery({ queryKey: ['staff', 'status=ACTIVE'], queryFn: () => fetchApi<S[]>('/api/staff?status=ACTIVE'), enabled: canAct })
  const { data: titles } = useQuery({ queryKey: ['job-titles'], queryFn: () => fetchApi<T[]>('/api/job-titles'), enabled: sa })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['staff-one', id] }); qc.invalidateQueries({ queryKey: ['staff'] }) }
  const err = (e: Error) => notify.error(e.message)
  const act = useMutation({ mutationFn: (action: string) => fetchApi(`/api/staff/${id}/actions`, { method: 'POST', body: JSON.stringify({ action }) }), onSuccess: () => { notify.success(L('Done', 'تمام')); refresh() }, onError: err })
  const manager = useMutation({ mutationFn: (managerId: string | null) => fetchApi(`/api/staff/${id}/manager`, { method: 'PUT', body: JSON.stringify({ managerId }) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); refresh() }, onError: err })
  const title = useMutation({ mutationFn: (titleId: string | null) => fetchApi(`/api/users/${id}/job-title`, { method: 'PUT', body: JSON.stringify({ titleId }) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); refresh() }, onError: err })
  const stay = useMutation({ mutationFn: () => fetchApi(`/api/staff/${id}/end-service`, { method: 'DELETE' }), onSuccess: () => { notify.success(L('Done', 'تمام')); refresh() }, onError: err })
  const endService = useMutation({
    mutationFn: () => fetchApi<{ planned?: string; tasks: number; crm: number; crmTasks: number; groups: number; grants: number }>(`/api/staff/${id}/end-service`, { method: 'POST', body: JSON.stringify({ ...end, groups: p?.teacherId && end.groups.length ? end.groups : null, handTo: end.handTo || null, lastDay: end.lastDay || null }) }),
    onSuccess: (r) => { notify.success(r.planned ? L(`Saved. The account stops by itself after ${r.planned}.`, `اتحفظ. الحساب هيقف لوحده بعد يوم ${r.planned}.`) : L(`Service ended. Moved: ${r.tasks} tasks, ${r.crm + r.crmTasks} CRM, ${r.groups} groups.`, `الخدمة اتنهت. اتنقل: ${arCount(r.tasks, AR_NOUN.task)}، ${r.crm + r.crmTasks} CRM، ${arCount(r.groups, AR_NOUN.group)}.`)); setEnding(false); refresh() },
    onError: async (e: Error) => { // S2523: the clashes, then «go ahead» is his decision and it is written
      if ((e as { code?: string }).code !== 'CLASH_ASK') return err(e)
      if (await ask(e.message.split(' · ')[ar ? 1 : 0]?.split(' | ').join('\n') ?? e.message, { yes: L('Go ahead anyway', 'كمّل برضه') })) { setEnd({ ...end, goAhead: true }); setTimeout(() => endService.mutate(), 0) }
    },
  })

  const groups = useMemo(() => {
    const m = new Map<string, Perm[]>()
    for (const r of p?.permissions?.table ?? []) {
      const acts = r.actions.filter((a) => a.allowed || (onlyFrom === 'SPECIAL' && a.from !== 'CODE' && a.from !== 'ROLE_PAGE'))
      const keep = onlyFrom === 'ALL' ? acts.length > 0 : r.actions.some((a) => ['TEMPORARY', 'PERSON', 'PLACE', 'TITLE'].includes(a.from))
      if (keep) m.set(r.category, [...(m.get(r.category) ?? []), r])
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [p, onlyFrom])

  if (error) return <p className="p-6 text-center text-sm text-rose-700">{(error as Error).message}</p>
  if (!p) return <p className="p-6 text-center text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>
  const self = session?.user?.id === p.id
  const held = heldLines(p.inHands)
  const fitTitles = (titles ?? []).filter((t) => t.isActive && t.baseRole === p.role)
  const handCandidates = (others ?? []).filter((o) => o.id !== p.id)
  const left = leftBehind(p.handover, end.handTo ? { tasks: end.moveTasks, crm: end.moveCrm, groups: end.groups.filter((g) => g.teacherId).length >= p.handover.groups } : { groups: p.handover.groups > 0 && end.groups.filter((g) => g.teacherId).length >= p.handover.groups })

  return (
    <div className="mx-auto max-w-5xl space-y-4 p-3 sm:p-4">
      <Link href="/dashboard/staff" className="flex items-center gap-1 text-sm text-indigo-700"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{L('All staff', 'كل الموظفين')}</Link>

      <section className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="staff-card">
        <div className="flex flex-wrap items-center gap-3">
          <div className="flex h-14 w-14 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-lg font-bold text-slate-600">{p.photo ? <img src={p.photo} alt="" className="h-full w-full object-cover" /> : p.name.slice(0, 1)}</div>
          <div className="min-w-0 flex-1">
            <h1 className="flex flex-wrap items-center gap-2 text-lg font-bold text-slate-900">{p.name}
              {p.title && <span className="rounded-full px-2 py-0.5 text-xs font-medium text-white" style={{ backgroundColor: p.title.color ?? '#64748b' }}>{ar ? p.title.nameAr : p.title.nameEn}</span>}
            </h1>
            <p className="text-sm text-slate-500">{roleName(p.role, ar)} · {p.email}</p>
            <p className="text-xs text-slate-500">{p.allPlaces ? L('All branches', 'كل الفروع') : [p.primaryPlace?.name, ...p.extraPlaces.map((x) => x.name)].filter(Boolean).join('، ') || L('No branch', 'من غير فرع')}
              {' · '}{L('last sign-in', 'آخر دخول')}: {p.lastLogin ? fmt(p.lastLogin) : L('never', 'ولا مرة')}
              {p.twoStep && <span className="ms-1 inline-flex items-center gap-0.5 text-emerald-700"><ShieldCheck className="h-3.5 w-3.5" />{L('two-step', 'خطوتين')}</span>}
            </p>
          </div>
          <span className={`rounded-full px-3 py-1 text-xs font-semibold ${p.status === 'STOPPED' ? 'bg-slate-200 text-slate-600' : p.status === 'ON_LEAVE' ? 'bg-amber-100 text-amber-800' : 'bg-emerald-100 text-emerald-800'}`}>{p.status === 'STOPPED' ? L('Stopped', 'موقوف') : p.status === 'ON_LEAVE' ? L('On leave', 'أجازة') : L('Working', 'شغّال')}</span>
        </div>

        {canAct && !self && (
          <div className="mt-3 flex flex-wrap gap-2 border-t border-slate-100 pt-3">
            {p.status === 'STOPPED'
              ? <button disabled={act.isPending} type="button" className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm" onClick={() => act.mutate('activate')}><Power className="h-4 w-4" />{L('Activate', 'فعّل')}</button>
              : <button disabled={act.isPending} type="button" className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm" onClick={async () => { if (await ask(L(`Stop ${p.name}'s account? They are signed out at once.`, `توقف حساب ${p.name}؟ هيخرج من السيستم على طول.`) + leftText(leftBehind(p.handover)))) act.mutate('stop') }}><Power className="h-4 w-4" />{L('Stop', 'وقّف')}</button>}
            <button disabled={act.isPending} type="button" className="flex min-h-10 items-center gap-1 rounded-xl border border-slate-200 px-3 text-sm" onClick={async () => { if (await ask(L('Sign this person out on every device?', 'تخرّجه من كل الأجهزة؟'))) act.mutate('signout') }}><LogOut className="h-4 w-4" />{L('Sign out everywhere', 'خروج من كل الأجهزة')}</button>
            <Link href="/dashboard/admin/credential-management" className="flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-sm">{L('Reset password / move branch', 'تغيير الباسورد / نقل فرع')}</Link>
            {p.teacherId && <Link href={`/dashboard/teachers?q=${encodeURIComponent(p.name)}`} className="flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-sm">{L('Instructor file', 'ملف المدرب')}</Link>}
            {p.status !== 'STOPPED' && <button type="button" className="flex min-h-10 items-center gap-1 rounded-xl border border-rose-200 px-3 text-sm text-rose-700" onClick={() => setEnding(true)} data-testid="staff-end"><UserMinus className="h-4 w-4" />{L('End of service', 'إنهاء خدمة')}</button>}
          </div>
        )}
      </section>

      {p.lastDay && (
        <section className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900" data-testid="staff-last-day">
          <p><b>{L('Last working day', 'آخر يوم شغل')}: {p.lastDay.day}</b> — {p.lastDay.reason}. {L('The account stops by itself after it.', 'الحساب هيقف لوحده بعده.')}</p>
          {canAct && !self && <button type="button" disabled={stay.isPending} onClick={async () => { if (await ask(L('They stay? The last day is removed.', 'هيكمّل معانا؟ آخر يوم هيتشال.'))) stay.mutate() }} className="min-h-11 rounded-xl border border-amber-300 bg-white px-3">{L('They stay', 'هيكمّل')}</button>}
        </section>
      )}

      {ending && (
        <section className="space-y-2 rounded-2xl border border-rose-200 bg-rose-50 p-4 text-sm" data-testid="staff-end-form">
          <p className="font-semibold text-rose-900">{L('End of service — one step', 'إنهاء خدمة — خطوة واحدة')}</p>
          <p className="text-xs text-rose-800">{L('The account stops, is signed out everywhere and loses temporary permissions. Nothing is deleted; the history stays.', 'الحساب بيتوقف، ويخرج من كل الأجهزة، وصلاحياته المؤقتة بتتلغي. مفيش حاجة بتتمسح، والتاريخ بيفضل.')}</p>
          <input className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3" maxLength={300} placeholder={L('Reason (e.g. resigned)', 'السبب (مثلاً استقال)')} value={end.reason} onChange={(e) => setEnd({ ...end, reason: e.target.value })} />
          <select className="h-11 w-full rounded-xl border border-slate-200 bg-white px-3" value={end.handTo} onChange={(e) => setEnd({ ...end, handTo: e.target.value })}>
            <option value="">{L('Hand over to… (optional)', 'يسلّم لمين… (اختياري)')}</option>
            {handCandidates.map((o) => <option key={o.id} value={o.id}>{o.name} — {roleName(o.role, ar)}</option>)}
          </select>
          {end.handTo && (
            <div className="flex flex-wrap gap-3">
              <label className="flex items-center gap-1"><input type="checkbox" className="h-5 w-5" checked={end.moveTasks} onChange={(e) => setEnd({ ...end, moveTasks: e.target.checked })} />{L(`Open tasks (${p.handover.openTasks})`, `المهام المفتوحة (${p.handover.openTasks})`)}</label>
              <label className="flex items-center gap-1"><input type="checkbox" className="h-5 w-5" checked={end.moveCrm} onChange={(e) => setEnd({ ...end, moveCrm: e.target.checked })} />{L(`CRM contacts (${p.handover.crmOwned})`, `عملاء الـ CRM (${p.handover.crmOwned})`)}</label>
            </div>
          )}
          {p.teacherId && p.handover.groups > 0 && <GroupPicker id={id} value={end.groups} onChange={(groups) => setEnd({ ...end, groups, goAhead: false })} />}
          <label className="block text-xs text-rose-800">{L('Last working day (empty = stop now)', 'آخر يوم شغل (سيبه فاضي = يقف دلوقتي)')}
            <DateInput className="mt-1 h-11 rounded-xl border-slate-200 bg-white" value={end.lastDay} min={cairoToday()} onChange={(e) => setEnd({ ...end, lastDay: e.target.value })} />
          </label>
          {held.length > 0 && <ul className="list-disc space-y-0.5 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 ps-7 text-amber-900" data-testid="staff-in-hands">{held.map((x) => <li key={x}>{x}</li>)}</ul>}
          {left && <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-amber-900" data-testid="staff-left-behind">⚠{leftText(left)}</p>}
          <div className="flex gap-2">
            <button type="button" disabled={end.reason.trim().length < 3 || endService.isPending} onClick={async () => { if (await ask((end.lastDay ? L(`${p.name}'s last working day is ${end.lastDay}?`, `آخر يوم شغل لـ ${p.name} هو ${end.lastDay}؟`) : L(`End ${p.name}'s service now?`, `تنهي خدمة ${p.name} دلوقتي؟`)) + leftText(left), { yes: L('End service', 'إنهاء الخدمة') })) endService.mutate() }} className="min-h-11 rounded-xl bg-rose-600 px-4 font-semibold text-white disabled:opacity-50">{L('End service', 'إنهاء الخدمة')}</button>
            <button type="button" onClick={() => setEnding(false)} className="min-h-11 rounded-xl border border-slate-200 bg-white px-4">{L('Cancel', 'إلغاء')}</button>
          </div>
        </section>
      )}

      {canAct && !self && (p.status === 'STOPPED' || p.lastDay) && <ExitSheet id={id} />}

      <Tabs value={tab ?? 'summary'} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start" data-testid="staff-tabs">
          <TabsTrigger value="summary">{L('Summary', 'ملخص')}</TabsTrigger>
          {can('salaries', 'read') && <TabsTrigger value="pay">{L('Pay', 'أجره')}</TabsTrigger>}
          <TabsTrigger value="time">{L('Times and leaves', 'مواعيده وإجازاته')}</TabsTrigger>
          <TabsTrigger value="work">{L('Work', 'مهامه')}</TabsTrigger>
          {canAct && p.role !== 'SUPER_ADMIN' && <TabsTrigger value="papers">{L('Papers', 'ورقه')}</TabsTrigger>}
          {p.permissions && <TabsTrigger value="access">{L('Permissions', 'صلاحياته')}</TabsTrigger>}
        </TabsList>
        {can('salaries', 'read') && <TabsContent value="pay" className="pt-3"><PayPart id={p.id} /></TabsContent>}
        <TabsContent value="time" className="pt-3"><TimePart id={p.id} name={p.name} /></TabsContent>
        <TabsContent value="work" className="pt-3"><WorkPart id={p.id} /></TabsContent>
        <TabsContent value="summary" className="space-y-4 pt-3">
      <div className="grid gap-4 md:grid-cols-2">
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <p className="font-semibold text-slate-800">{L('Job title', 'المسمّى الوظيفي')}</p>
          {sa && !self ? (
            <select className="h-11 w-full rounded-xl border border-slate-200 px-3" value={p.title?.id ?? ''} onChange={(e) => title.mutate(e.target.value || null)} data-testid="staff-title">
              <option value="">{L(`No title (plain ${roleName(p.role, false)})`, `من غير مسمّى (${roleName(p.role, true)} عادي)`)}</option>
              {fitTitles.map((t) => <option key={t.id} value={t.id}>{ar ? t.nameAr : t.nameEn}</option>)}
            </select>
          ) : <p className="text-slate-600">{p.title ? (ar ? p.title.nameAr : p.title.nameEn) : L('No title', 'من غير مسمّى')}</p>}
          {p.permissions?.titleIgnored && <p className="text-xs text-amber-700">{L('The title is closed or on another role, so it is not applied.', 'المسمّى مقفول أو على دور تاني، فمش بيتطبّق.')}</p>}
          <p className="pt-2 font-semibold text-slate-800">{L('Direct manager', 'المدير المباشر')}</p>
          {canAct && !self ? (
            <select className="h-11 w-full rounded-xl border border-slate-200 px-3" value={p.manager?.id ?? ''} onChange={(e) => manager.mutate(e.target.value || null)} data-testid="staff-manager">
              <option value="">{L('Nobody', 'مفيش')}</option>
              {handCandidates.map((o) => <option key={o.id} value={o.id}>{o.name} — {roleName(o.role, ar)}</option>)}
            </select>
          ) : <p className="text-slate-600">{p.manager?.name ?? L('Nobody', 'مفيش')}</p>}
          <p className="text-xs text-slate-500">{L('Their requests and escalations go to the direct manager first.', 'طلباته والتصعيد بيروحوا لمديره المباشر الأول.')}</p>
          {p.reports.length > 0 && <p className="text-xs text-slate-600">{L('Reports to them', 'تحت إدارته')}: {p.reports.map((r) => r.name).join('، ')}</p>}
        </section>
        <section className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
          <p className="font-semibold text-slate-800">{L('Last activity', 'آخر نشاط')}</p>
          {p.activity.length === 0 && <p className="text-slate-500">{L('Nothing recorded yet.', 'مفيش حاجة متسجّلة لسه.')}</p>}
          <div className="max-h-56 space-y-1 overflow-auto">
            {p.activity.map((a) => <p key={a.id} className="flex justify-between gap-2 text-xs"><span className="text-slate-700">{auditLine(a.action, a.entityType, ar)}</span><span className="shrink-0 text-slate-400">{fmt(a.timestamp)}</span></p>)}
          </div>
        </section>
      </div>

      {canAct && p.role !== 'SUPER_ADMIN' && (
        <OnboardingPanel userId={p.id} self={self} />
      )}
        </TabsContent>
        {canAct && p.role !== 'SUPER_ADMIN' && <TabsContent value="papers" className="pt-3"><StaffFilePanel userId={p.id} /></TabsContent>}
        <TabsContent value="access" className="pt-3">

      <section className="space-y-2" data-testid="staff-perms">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-base font-bold text-slate-900">{L('What they can do — and why', 'يقدر يعمل إيه — وليه')}</h2>
          <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs">
            {(['SPECIAL', 'ALL'] as const).map((k) => <button key={k} type="button" onClick={() => setOnlyFrom(k)} className={`rounded-lg px-3 py-2 ${onlyFrom === k ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{k === 'SPECIAL' ? L('Only what differs from the role', 'المختلف عن الدور بس') : L('Everything allowed', 'كل المسموح')}</button>)}
          </div>
        </div>
        <div className="flex flex-wrap gap-1 text-[11px]">
          {(Object.keys(SOURCE_LABEL) as Source[]).filter((s) => s !== 'SUPER_ADMIN').map((s) => <span key={s} className={`rounded-full px-2 py-0.5 ${SRC_TONE[s]}`}>{L(SOURCE_LABEL[s][0], SOURCE_LABEL[s][1])}</span>)}
        </div>
        {p.role === 'SUPER_ADMIN' && <p className="text-sm text-slate-600">{L('A Super Admin can do everything.', 'السوبر أدمن يقدر يعمل كل حاجة.')}</p>}
        {p.role !== 'SUPER_ADMIN' && groups.length === 0 && <p className="text-sm text-slate-500">{L('Nothing special: exactly the role’s permissions.', 'مفيش حاجة خاصة: صلاحيات الدور بالظبط.')}</p>}
        {p.role !== 'SUPER_ADMIN' && groups.map(([cat, rows]) => (
          <div key={cat} className="rounded-2xl border border-slate-200 bg-white">
            <p className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-800">{categoryName(cat, ar)}</p>
            {rows.map((r) => (
              <div key={r.resource} className="flex flex-wrap items-center gap-2 border-b border-slate-50 px-3 py-2 last:border-0">
                <p className="min-w-[140px] flex-1 text-sm text-slate-800">{resourceName(r.resource, ar)}</p>
                <div className="flex flex-wrap gap-1">
                  {r.actions.filter((a) => onlyFrom === 'ALL' ? a.allowed : (a.allowed || !['CODE', 'ROLE_PAGE'].includes(a.from))).map((a) => (
                    <span key={a.action} title={L(SOURCE_LABEL[a.from][0], SOURCE_LABEL[a.from][1])} className={`rounded-lg px-2 py-1 text-xs ${SRC_TONE[a.from]} ${a.allowed ? '' : 'line-through opacity-70'}`}>{actionName(a.action, ar)}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        ))}
      </section>
        </TabsContent>
      </Tabs>
    </div>
  )
}
