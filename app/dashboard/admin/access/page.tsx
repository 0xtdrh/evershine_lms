'use client'

/**
 * Staff overhaul piece ج (owner 4/12) — the easier permissions page (Super Admin). Tabs:
 * edit (a role or a job title: parts grouped like the menu, Arabic, a switch per action, warning before sensitive ones,
 * S313 «least access» start for titles) · who can? · compare · change log · S305 view as (read-only, logged).
 * The old detailed page (/dashboard/admin/permissions) stays for advanced use; both write the same rows.
 */
import Link from 'next/link'
import { useMemo, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck2, Eye, GitCompare, History, Lock, RotateCcw, ShieldCheck, TriangleAlert, Users } from 'lucide-react'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { ask } from '@/components/ui/confirm-dialog'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessReview } from '@/components/access/AccessReview'
import { RESOURCE_META, categoryName, resourceName, roleName } from '@/lib/admin/permission-labels'
import { ACTION_VERB_AR, ACTION_VERB_EN, MINIMUM_TEMPLATES, templateChanges } from '@/lib/access/rules'
import { SOURCE_LABEL, type Source } from '@/lib/staff/rules'
import { navLabel } from '@/lib/i18n/nav'
import { buildHubs, hubLabel } from '@/lib/navigation/sections'
import { NAV_ITEMS, TEACHER_NAV_ITEMS, isNavItemVisible } from '@/app/dashboard/layout-client'

type Cell = { action: string; allowed: boolean; from: string; base?: boolean; locked?: boolean; risky: boolean }
type Row = { resource: string; category: string; actions: Cell[] }
type Table = { label: { en: string; ar: string }; role: string; rows: Row[] }
type Title = { id: string; nameEn: string; nameAr: string; baseRole: string; color: string | null; isActive: boolean }
type U = { id: string; email: string; role: string; isActive: boolean; name: string }
type Who = {
  resource: string; action: string; risky: boolean
  roles: { role: string; allowed: boolean; from: string; people: number }[]
  titles: { id: string; nameEn: string; nameAr: string; color: string | null; baseRole: string; allowed: boolean; own: boolean; people: number }[]
  places: { campus: string; role: string; allowed: boolean }[]
  persons: { userId: string; email: string; role: string; allowed: boolean }[]
  temporary: { userId: string; email: string; endsAt: string }[]
}
type Log = { id: string; at: string; by: string; kind: string; op: string; role: string | null; resource: string | null; action: string | null; allowed: boolean | null; before: boolean | null; count: number | null; name: string | null }
const ROLES = ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']
const ACTIONS = ['read', 'create', 'update', 'delete', 'approve', 'export']
const TABS = ['edit', 'who', 'compare', 'log', 'view', 'review'] as const
const verb = (a: string, ar: boolean) => (ar ? ACTION_VERB_AR[a] : ACTION_VERB_EN[a]) ?? a
const fmt = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const srcName = (s: string, ar: boolean) => (SOURCE_LABEL[s as Source] ? (ar ? SOURCE_LABEL[s as Source][1] : SOURCE_LABEL[s as Source][0]) : s === 'ROLE' ? L('Base role', 'الدور الأساسي') : s)

function SubjectPicker({ value, onChange, titles, people, ar }: { value: string; onChange: (v: string) => void; titles: Title[]; people?: boolean; ar: boolean }) {
  const [q, setQ] = useState('')
  const { data: users } = useQuery({ queryKey: ['access-users', q], queryFn: () => fetchPaginatedApi<U>(`/api/users?query=${encodeURIComponent(q)}&limit=8`), enabled: !!people && q.trim().length >= 2 })
  return (
    <div className="space-y-1">
      <select className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={value.startsWith('USER:') ? '' : value} onChange={(e) => onChange(e.target.value)}>
        <option value="">{L('Pick a role or a job title…', 'اختار دور أو مسمّى…')}</option>
        <optgroup label={L('Roles', 'الأدوار')}>{ROLES.map((r) => <option key={r} value={`ROLE:${r}`}>{roleName(r, ar)}</option>)}</optgroup>
        {titles.length > 0 && <optgroup label={L('Job titles', 'المسمّيات')}>{titles.filter((t) => t.isActive).map((t) => <option key={t.id} value={`TITLE:${t.id}`}>{ar ? t.nameAr : t.nameEn} ({roleName(t.baseRole, ar)})</option>)}</optgroup>}
      </select>
      {people && (
        <div>
          <input className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('…or a person (name or e-mail)', '…أو شخص (الاسم أو الإيميل)')} value={q} onChange={(e) => setQ(e.target.value)} />
          {(users?.data ?? []).filter((u) => !['STUDENT', 'PARENT', 'GUARDIAN'].includes(u.role)).map((u) => (
            <button key={u.id} type="button" onClick={() => { onChange(`USER:${u.id}`); setQ('') }} className="mt-1 flex w-full items-center gap-2 rounded-lg p-2 text-start text-sm hover:bg-slate-50"><b>{u.name || u.email}</b><span className="text-xs text-slate-500">{roleName(u.role, ar)}</span></button>
          ))}
          {value.startsWith('USER:') && <p className="mt-1 text-xs text-indigo-700">{L('A person is picked', 'اخترت شخص')} · <button type="button" className="underline" onClick={() => onChange('')}>{L('clear', 'شيل')}</button></p>}
        </div>
      )}
    </div>
  )
}

export default function AccessPage() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data: session, status } = useSession()
  const sa = session?.user?.role === 'SUPER_ADMIN'
  const [urlTab, setTab] = useUrlTab()
  const tab = (TABS as readonly string[]).includes(urlTab ?? '') ? (urlTab as (typeof TABS)[number]) : 'edit'
  const [subject, setSubject] = useState('ROLE:SECRETARY')
  const [q, setQ] = useState('')
  const [onlyChanged, setOnlyChanged] = useState(false)
  const [whoRes, setWhoRes] = useState('refunds')
  const [whoAct, setWhoAct] = useState('approve')
  const [cmpA, setCmpA] = useState('ROLE:SECRETARY')
  const [cmpB, setCmpB] = useState('ROLE:BRANCH_MANAGER')
  const [viewSubject, setViewSubject] = useState('')

  const { data: titles } = useQuery({ queryKey: ['job-titles'], queryFn: () => fetchApi<Title[]>('/api/job-titles'), enabled: sa })
  const { data: table } = useQuery({ queryKey: ['access', subject], queryFn: () => fetchApi<Table>(`/api/access?subject=${subject}`), enabled: sa && tab === 'edit' && !!subject })
  const { data: who } = useQuery({ queryKey: ['access-who', whoRes, whoAct], queryFn: () => fetchApi<Who>(`/api/access/who?resource=${whoRes}&action=${whoAct}`), enabled: sa && tab === 'who' })
  const { data: cmp } = useQuery({ queryKey: ['access-cmp', cmpA, cmpB], queryFn: () => fetchApi<{ a: { en: string; ar: string }; b: { en: string; ar: string }; diff: { resource: string; category: string; action: string; a: boolean; b: boolean }[] }>(`/api/access/compare?a=${cmpA}&b=${cmpB}`), enabled: sa && tab === 'compare' && !!cmpA && !!cmpB })
  const { data: log } = useQuery({ queryKey: ['access-log'], queryFn: () => fetchApi<Log[]>('/api/access/log?take=150'), enabled: sa && tab === 'log' })
  const view = useMutation({ mutationFn: (s: string) => fetchApi<{ label: { en: string; ar: string }; role: string; permissions: Record<string, string[]> }>('/api/access/view-as', { method: 'POST', body: JSON.stringify({ subject: s }) }), onError: (e: Error) => notify.error(e.message) })
  const save = useMutation({
    mutationFn: (changes: { resource: string; action: string; allowed: boolean | null }[]) => fetchApi<Table>('/api/access', { method: 'PUT', body: JSON.stringify({ subject, changes }) }),
    onSuccess: (t) => { qc.setQueryData(['access', subject], t); qc.invalidateQueries({ queryKey: ['job-titles'] }); notify.success(L('Saved — works within seconds', 'اتحفظ — بيشتغل في خلال ثواني')) },
    onError: (e: Error) => notify.error(e.message),
  })

  const groups = useMemo(() => {
    const m = new Map<string, Row[]>()
    for (const r of table?.rows ?? []) {
      if (onlyChanged && !r.actions.some((c) => c.from === 'ROLE_PAGE' || c.from === 'TITLE')) continue
      if (q.trim() && !`${r.resource} ${resourceName(r.resource, false)} ${resourceName(r.resource, true)}`.toLowerCase().includes(q.trim().toLowerCase())) continue
      m.set(r.category, [...(m.get(r.category) ?? []), r])
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [table, q, onlyChanged])

  if (status !== 'loading' && !sa) return <AccessDenied title={L('Permissions', 'الصلاحيات')} message={L('Super Admin only.', 'للسوبر أدمن بس.')} />
  const isTitle = subject.startsWith('TITLE:')
  const flip = async (r: Row, c: Cell) => {
    if (c.locked) return
    const next = !c.allowed
    if (next && c.risky && !(await ask(L(`«${verb(c.action, false)} · ${resourceName(r.resource, false)}» is sensitive (money, people or data). Give it?`, `«${verb(c.action, true)} · ${resourceName(r.resource, true)}» صلاحية حساسة (فلوس أو ناس أو بيانات). تديها؟`), { yes: L('Give', 'إدّي') }))) return
    save.mutate([{ resource: r.resource, action: c.action, allowed: next }])
  }
  const backToDefault = (r: Row) => save.mutate(r.actions.filter((c) => c.from === 'ROLE_PAGE' || c.from === 'TITLE').map((c) => ({ resource: r.resource, action: c.action, allowed: null })))
  const applyTemplate = async (keep: string[]) => {
    if (!table) return
    const cur = (res: string, a: string) => table.rows.find((x) => x.resource === res)?.actions.find((x) => x.action === a)?.allowed ?? false
    const changes = templateChanges(keep, table.rows.map((x) => x.resource), cur)
    if (!changes.length) return notify.success(L('Already at the minimum', 'هو أصلاً على الحد الأدنى'))
    if (await ask(L(`Turn off ${changes.length} permission(s), keeping only «see» on the template's parts?`, `هتقفل ${changes.length} صلاحية، وتسيب «يشوف» بس في أجزاء القالب. تكمّل؟`), { yes: L('Apply', 'طبّق') })) save.mutate(changes)
  }
  const viewItems = view.data ? [...(view.data.role === 'TEACHER' ? TEACHER_NAV_ITEMS : []), ...NAV_ITEMS.filter((i) => !i.legacy && isNavItemVisible(i, view.data!.role, view.data!.permissions as never))] : []

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><ShieldCheck className="h-5 w-5 text-indigo-600" /> {L('Permissions — the easy way', 'الصلاحيات بسهولة')}</h1>
          <p className="text-sm text-slate-500">{L('Pick a role or a job title and switch what it may do. Changes work within seconds.', 'اختار دور أو مسمّى وقلّب يقدر يعمل إيه. التغيير بيشتغل في خلال ثواني.')}</p>
        </div>
        <Link href="/dashboard/admin/permissions" className="flex min-h-10 items-center rounded-xl border border-slate-200 px-3 text-xs text-slate-600">{L('Detailed page (advanced)', 'الصفحة التفصيلية (متقدم)')}</Link>
      </div>

      <div className="flex gap-1 overflow-x-auto rounded-xl border border-slate-200 bg-white p-1 text-sm">
        {([['edit', ShieldCheck, 'Change', 'تعديل'], ['who', Users, 'Who can?', 'مين يقدر؟'], ['compare', GitCompare, 'Compare', 'مقارنة'], ['log', History, 'Change log', 'السجل'], ['view', Eye, 'View as', 'اتفرّج كأنه هو'], ['review', CalendarCheck2, '3-monthly review', 'مراجعة كل 3 شهور']] as const).map(([k, Icon, en, a]) => (
          <button key={k} type="button" onClick={() => setTab(k)} className={`flex shrink-0 items-center gap-1 rounded-lg px-3 py-2 ${tab === k ? 'bg-slate-900 text-white' : 'text-slate-600'}`}><Icon className="h-4 w-4" />{L(en, a)}</button>
        ))}
      </div>

      {tab === 'edit' && (
        <section className="space-y-3" data-testid="access-edit">
          <SubjectPicker value={subject} onChange={(v) => v && setSubject(v)} titles={titles ?? []} ar={ar} />
          <div className="flex flex-wrap items-center gap-2">
            <input className="h-10 min-w-[180px] flex-1 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Search a part…', 'دوّر على جزء…')} value={q} onChange={(e) => setQ(e.target.value)} />
            <label className="flex items-center gap-1 text-xs text-slate-600"><input type="checkbox" className="h-5 w-5" checked={onlyChanged} onChange={(e) => setOnlyChanged(e.target.checked)} />{L('Changed only', 'المتغيّر بس')}</label>
          </div>
          {isTitle && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-violet-50 p-2 text-xs text-violet-900">
              <span>{L('Least access — start from:', 'أقل صلاحيات — ابدأ من:')}</span>
              {MINIMUM_TEMPLATES.map((t) => <button key={t.key} type="button" onClick={() => applyTemplate(t.keep)} className="rounded-lg border border-violet-200 bg-white px-2 py-1">{ar ? t.ar : t.en}</button>)}
            </div>
          )}
          <p className="text-xs text-slate-500">{L('Green = allowed. Tap to switch. Blue ring = changed from the default. 🔒 = cannot be changed here. ⚠ = sensitive.', 'الأخضر = مسموح. دوس عشان تقلب. الحلقة الزرقا = متغيّر عن الافتراضي. 🔒 = مايتغيّرش من هنا. ⚠ = حساسة.')}</p>
          {groups.map(([cat, rows]) => (
            <div key={cat} className="rounded-2xl border border-slate-200 bg-white">
              <p className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-800">{categoryName(cat, ar)}</p>
              {rows.map((r) => (
                <div key={r.resource} className="flex flex-wrap items-center gap-2 border-b border-slate-50 px-3 py-2 last:border-0">
                  <div className="min-w-[150px] flex-1 text-sm">
                    <p className="font-medium text-slate-800">{resourceName(r.resource, ar)}</p>
                    {r.actions.some((c) => c.from === 'ROLE_PAGE' || c.from === 'TITLE') && <button type="button" className="flex items-center gap-1 text-xs text-indigo-700" onClick={() => backToDefault(r)}><RotateCcw className="h-3 w-3" />{L('Back to default', 'رجّع للافتراضي')}</button>}
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {r.actions.map((c) => (
                      <button key={c.action} type="button" disabled={c.locked || save.isPending} onClick={() => flip(r, c)} data-perm={`${r.resource}:${c.action}`} data-on={c.allowed ? '1' : '0'}
                        className={`flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium ${c.locked ? 'bg-slate-50 text-slate-300' : c.allowed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500 line-through'} ${c.from === 'ROLE_PAGE' || c.from === 'TITLE' ? 'ring-2 ring-indigo-400' : ''}`}>
                        {c.locked && <Lock className="h-3 w-3" />}{verb(c.action, ar)}{c.risky && c.allowed && <TriangleAlert className="h-3 w-3 text-amber-600" />}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </section>
      )}

      {tab === 'who' && (
        <section className="space-y-3" data-testid="access-who">
          <div className="grid gap-2 sm:grid-cols-2">
            <select className="h-11 rounded-xl border border-slate-200 px-3 text-sm" value={whoRes} onChange={(e) => setWhoRes(e.target.value)}>
              {Object.keys(RESOURCE_META).sort((a, b) => resourceName(a, ar).localeCompare(resourceName(b, ar), ar ? 'ar' : 'en')).map((r) => <option key={r} value={r}>{resourceName(r, ar)}</option>)}
            </select>
            <select className="h-11 rounded-xl border border-slate-200 px-3 text-sm" value={whoAct} onChange={(e) => setWhoAct(e.target.value)}>
              {ACTIONS.map((a) => <option key={a} value={a}>{verb(a, ar)}</option>)}
            </select>
          </div>
          {who && (
            <div className="space-y-3 text-sm">
              <p className="font-semibold text-slate-900">{L('Who may', 'مين يقدر')} «{verb(who.action, ar)} · {resourceName(who.resource, ar)}»{who.risky && <span className="ms-2 text-xs text-amber-700">⚠ {L('sensitive', 'حساسة')}</span>}</p>
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="mb-1 text-xs font-bold text-slate-500">{L('Roles', 'الأدوار')}</p>
                {who.roles.map((r) => <p key={r.role} className="flex justify-between gap-2"><span className={r.allowed ? 'text-emerald-800' : 'text-slate-400 line-through'}>{roleName(r.role, ar)} <span className="text-xs text-slate-500">({L(`${r.people} people`, `${r.people} شخص`)})</span></span><span className="text-xs text-slate-500">{srcName(r.from, ar)}</span></p>)}
              </div>
              {who.titles.length > 0 && (
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="mb-1 text-xs font-bold text-slate-500">{L('Job titles', 'المسمّيات')}</p>
                  {who.titles.map((t) => <p key={t.id} className="flex justify-between gap-2"><span className={t.allowed ? 'text-emerald-800' : 'text-slate-400 line-through'}>{ar ? t.nameAr : t.nameEn} <span className="text-xs text-slate-500">({L(`${t.people} people`, `${t.people} شخص`)})</span></span><span className="text-xs text-slate-500">{t.own ? L('the title itself', 'من المسمّى نفسه') : L(`like ${roleName(t.baseRole, false)}`, `زي ${roleName(t.baseRole, true)}`)}</span></p>)}
                </div>
              )}
              {(who.places.length > 0 || who.persons.length > 0 || who.temporary.length > 0) && (
                <div className="rounded-2xl border border-slate-200 bg-white p-3">
                  <p className="mb-1 text-xs font-bold text-slate-500">{L('Exceptions', 'استثناءات')}</p>
                  {who.places.map((p, i) => <p key={`p${i}`} className={p.allowed ? 'text-emerald-800' : 'text-rose-700'}>{L('Branch', 'فرع')} {p.campus} · {p.role === 'ALL' ? L('every role', 'كل الأدوار') : roleName(p.role, ar)} — {p.allowed ? L('allowed', 'مسموح') : L('blocked', 'ممنوع')}</p>)}
                  {who.persons.map((p) => <p key={p.userId} className={p.allowed ? 'text-emerald-800' : 'text-rose-700'}>{p.email} · {roleName(p.role, ar)} — {p.allowed ? L('allowed (personal)', 'مسموح (استثناء شخصي)') : L('blocked (personal)', 'ممنوع (استثناء شخصي)')}</p>)}
                  {who.temporary.map((t) => <p key={t.userId} className="text-indigo-800">{t.email} — {L('temporary until', 'مؤقتة لحد')} {fmt(t.endsAt)}</p>)}
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {tab === 'compare' && (
        <section className="space-y-3" data-testid="access-compare">
          <div className="grid gap-2 sm:grid-cols-2">
            <SubjectPicker value={cmpA} onChange={setCmpA} titles={titles ?? []} people ar={ar} />
            <SubjectPicker value={cmpB} onChange={setCmpB} titles={titles ?? []} people ar={ar} />
          </div>
          {cmp && (cmp.diff.length === 0
            ? <p className="rounded-xl bg-emerald-50 p-3 text-sm text-emerald-800">{L('Exactly the same permissions.', 'نفس الصلاحيات بالظبط.')}</p>
            : (
              <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
                <table className="w-full text-sm">
                  <thead><tr className="border-b border-slate-100 text-xs text-slate-500"><th className="p-2 text-start">{L('Part', 'الجزء')}</th><th className="p-2">{ar ? cmp.a.ar : cmp.a.en}</th><th className="p-2">{ar ? cmp.b.ar : cmp.b.en}</th></tr></thead>
                  <tbody>{cmp.diff.map((d) => <tr key={`${d.resource}:${d.action}`} className="border-b border-slate-50"><td className="p-2">{verb(d.action, ar)} · {resourceName(d.resource, ar)}</td><td className="p-2 text-center">{d.a ? '✅' : '—'}</td><td className="p-2 text-center">{d.b ? '✅' : '—'}</td></tr>)}</tbody>
                </table>
                <p className="p-2 text-xs text-slate-500">{L(`${cmp.diff.length} difference(s)`, `${cmp.diff.length} اختلاف`)}</p>
              </div>
            ))}
        </section>
      )}

      {tab === 'review' && <AccessReview />}

      {tab === 'log' && (
        <section className="space-y-1" data-testid="access-log">
          {(log ?? []).length === 0 && <p className="text-sm text-slate-500">{L('No changes yet.', 'مفيش تغييرات لسه.')}</p>}
          {(log ?? []).map((l) => (
            <div key={l.id} className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white p-2 text-xs">
              <span className="text-slate-400">{fmt(l.at)}</span>
              <span className="font-semibold text-slate-700">{l.by}</span>
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-slate-600">{({ RolePermission: L('Role', 'دور'), JobTitlePermission: L('Title', 'مسمّى'), JobTitle: L('Title', 'مسمّى'), UserPermissionOverride: L('Person', 'شخص'), LocationPermissionOverride: L('Branch', 'فرع'), TemporaryGrant: L('Temporary', 'مؤقتة') } as Record<string, string>)[l.kind] ?? l.kind}</span>
              <span className="text-slate-800">
                {l.role ? `${roleName(l.role, ar)} · ` : ''}{l.name ? `${l.name} · ` : ''}{l.resource ? `${l.action ? verb(l.action, ar) + ' · ' : ''}${resourceName(l.resource, ar)}` : l.count != null ? L(`${l.count} row(s)`, `${l.count} سطر`) : ''}
              </span>
              <span className={l.op === 'DELETE' ? 'text-slate-500' : l.allowed ? 'text-emerald-700' : 'text-rose-700'}>
                {l.op === 'DELETE' ? L('back to default', 'رجع للافتراضي') : l.before != null && l.allowed != null ? `${l.before ? '✅' : '—'} → ${l.allowed ? '✅' : '—'}` : l.allowed == null ? '' : l.allowed ? L('allowed', 'مسموح') : L('blocked', 'ممنوع')}
              </span>
            </div>
          ))}
        </section>
      )}

      {tab === 'view' && (
        <section className="space-y-3" data-testid="access-view">
          <p className="text-sm text-slate-600">{L('See the system as a role, a title or a person sees it: their menu and what they may do. Read-only — nothing changes; the look is logged.', 'شوف السيستم زي ما دور أو مسمّى أو شخص بيشوفه: المنيو بتاعه ويقدر يعمل إيه. للفُرجة بس — مفيش حاجة بتتغيّر، والفُرجة بتتسجّل.')}</p>
          <SubjectPicker value={viewSubject} onChange={(v) => { setViewSubject(v); if (v) view.mutate(v) }} titles={titles ?? []} people ar={ar} />
          {view.data && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="mb-2 text-sm font-bold text-slate-900">{L('Their menu', 'المنيو بتاعه')} — {ar ? view.data.label.ar : view.data.label.en} <span className="text-xs font-normal text-slate-500">({roleName(view.data.role, ar)})</span></p>
                {buildHubs(viewItems, view.data.role).map((h) => (
                  <div key={h.key} className="mb-2">
                    <p className="text-xs font-bold text-slate-500">{hubLabel(h.key, ar)}</p>
                    <p className="text-sm text-slate-800">{h.items.map((i) => navLabel(i.name, ar ? 'ar' : 'en')).join(' · ')}</p>
                  </div>
                ))}
              </div>
              <div className="rounded-2xl border border-slate-200 bg-white p-3">
                <p className="mb-2 text-sm font-bold text-slate-900">{L('What they may do', 'يقدر يعمل إيه')}</p>
                <div className="max-h-[480px] space-y-1 overflow-auto">
                  {Object.entries(view.data.permissions).filter(([, a]) => a.length).sort(([a], [b]) => resourceName(a, ar).localeCompare(resourceName(b, ar), ar ? 'ar' : 'en')).map(([r, a]) => (
                    <p key={r} className="text-xs"><b className="text-slate-800">{resourceName(r, ar)}</b>: <span className="text-slate-600">{a.map((x) => verb(x, ar)).join('، ')}</span></p>
                  ))}
                </div>
              </div>
            </div>
          )}
        </section>
      )}
    </div>
  )
}
