'use client'

/**
 * Staff overhaul piece ب (owner 4/12, docs/design-staff-and-permissions.md) — job titles. Super Admin only.
 * A title sits on a base role; its permissions start as the base role's and change here. A title can never get more
 * than an Admin (locked), and risky extras are flagged (S313 «least access»). Titles with people are closed, not deleted.
 */
import { useMemo, useState } from 'react'
import { TitleScreenNumbers } from '@/components/job-titles/TitleScreenNumbers'
import { TitleMenuOrder } from '@/components/job-titles/TitleMenuOrder'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { BadgeCheck, Lock, RotateCcw, TriangleAlert, UserPlus, X } from 'lucide-react'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AccessDenied } from '@/components/AccessDenied'
import { ask } from '@/components/ui/confirm-dialog'
import { actionName, categoryName, resourceName, roleName } from '@/lib/admin/permission-labels'

type T = { id: string; key: string | null; nameEn: string; nameAr: string; baseRole: string; color: string | null; description: string | null; isActive: boolean; people: number; added: number; removed: number; risky: string[] }
type Cell = { action: string; allowed: boolean; from: 'TITLE' | 'ROLE'; base: boolean; locked: boolean; risky: boolean }
type Row = { resource: string; label: string; category: string; actions: Cell[] }
type Detail = { title: T; table: Row[]; people: { id: string; email: string; isActive: boolean; role: string }[]; risky: string[] }
type U = { id: string; email: string; role: string; isActive: boolean; name: string }
const ROLES = ['ADMIN', 'BRANCH_MANAGER', 'SECRETARY', 'ACCOUNTANT', 'MARKETING', 'TEACHER']
const blank = { nameEn: '', nameAr: '', baseRole: 'SECRETARY', color: '#6366F1', description: '' }

export default function JobTitlesPage() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data: session, status } = useSession()
  const sa = session?.user?.role === 'SUPER_ADMIN'
  const [openId, setOpenId] = useState<string | null>(null)
  const [form, setForm] = useState<typeof blank | null>(null)
  const [editing, setEditing] = useState(false)
  const [filter, setFilter] = useState<'all' | 'changed'>('all')
  const [q, setQ] = useState('')
  const [who, setWho] = useState('')

  const { data: titles } = useQuery({ queryKey: ['job-titles'], queryFn: () => fetchApi<T[]>('/api/job-titles'), enabled: sa })
  const { data: d } = useQuery({ queryKey: ['job-title', openId], queryFn: () => fetchApi<Detail>(`/api/job-titles/${openId}`), enabled: sa && !!openId })
  const { data: users } = useQuery({ queryKey: ['jt-users', who], queryFn: () => fetchPaginatedApi<U>(`/api/users?query=${encodeURIComponent(who)}&limit=8`), enabled: sa && who.trim().length >= 2 })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['job-titles'] }); qc.invalidateQueries({ queryKey: ['job-title', openId] }) }
  const err = (e: Error) => notify.error(e.message)

  const save = useMutation({
    mutationFn: () => editing && openId
      ? fetchApi(`/api/job-titles/${openId}`, { method: 'PATCH', body: JSON.stringify({ ...form, description: form!.description || null }) })
      : fetchApi<T>('/api/job-titles', { method: 'POST', body: JSON.stringify({ ...form, description: form!.description || null }) }),
    onSuccess: (t) => { notify.success(L('Saved', 'اتحفظ')); if (!editing) setOpenId((t as T).id); setForm(null); setEditing(false); refresh() },
    onError: err,
  })
  const perm = useMutation({
    mutationFn: (changes: { resource: string; action: string; allowed: boolean | null }[]) => fetchApi(`/api/job-titles/${openId}/permissions`, { method: 'PUT', body: JSON.stringify({ changes }) }),
    onSuccess: refresh,
    onError: err,
  })
  const close = useMutation({
    mutationFn: (id: string) => fetchApi<{ closed?: boolean; deleted?: boolean }>(`/api/job-titles/${id}`, { method: 'DELETE' }),
    onSuccess: (r) => { notify.success(r.deleted ? L('Deleted', 'اتمسح') : L('Closed', 'اتقفل')); if (r.deleted) setOpenId(null); refresh() },
    onError: err,
  })
  const reopen = useMutation({
    mutationFn: (t: T) => fetchApi(`/api/job-titles/${t.id}`, { method: 'PATCH', body: JSON.stringify({ nameEn: t.nameEn, nameAr: t.nameAr, baseRole: t.baseRole, color: t.color, description: t.description, isActive: true }) }),
    onSuccess: refresh,
    onError: err,
  })
  const assign = useMutation({
    mutationFn: ({ userId, titleId }: { userId: string; titleId: string | null }) => fetchApi(`/api/users/${userId}/job-title`, { method: 'PUT', body: JSON.stringify({ titleId }) }),
    onSuccess: () => { notify.success(L('Done', 'تمام')); setWho(''); refresh() },
    onError: err,
  })

  const groups = useMemo(() => {
    const rows = (d?.table ?? []).filter((r) => (filter === 'all' || r.actions.some((c) => c.from === 'TITLE')) && (!q.trim() || `${r.resource} ${r.label} ${resourceName(r.resource, true)}`.toLowerCase().includes(q.trim().toLowerCase())))
    const m = new Map<string, Row[]>()
    for (const r of rows) m.set(r.category, [...(m.get(r.category) ?? []), r])
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b))
  }, [d, filter, q])

  if (status !== 'loading' && !sa) return <AccessDenied title={L('Job titles', 'المسمّيات الوظيفية')} message={L('Super Admin only.', 'للسوبر أدمن بس.')} />

  const flip = async (r: Row, c: Cell) => {
    if (c.locked) return
    const next = !c.allowed
    if (next && !c.base && c.risky && !(await ask(L(`«${resourceName(r.resource, false)} · ${actionName(c.action, false)}» is a sensitive permission (money, people or data). Give only what the job needs. Give it anyway?`, `«${resourceName(r.resource, true)} · ${actionName(c.action, true)}» صلاحية حساسة (فلوس أو ناس أو بيانات). إدّي على قد الشغل بس. تديها برضه؟`), { yes: L('Give', 'إدّي') }))) return
    perm.mutate([{ resource: r.resource, action: c.action, allowed: next }])
  }
  const t = d?.title
  const staff = (users?.data ?? []).filter((u) => u.isActive && t && u.role === t.baseRole && !d?.people.some((p) => p.id === u.id))

  return (
    <div className="mx-auto max-w-6xl space-y-4 p-3 sm:p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><BadgeCheck className="h-5 w-5 text-indigo-600" /> {L('Job titles', 'المسمّيات الوظيفية')}</h1>
          <p className="text-sm text-slate-500">{L('A title sits on a base role and changes some of its permissions. It can never get more than an Admin.', 'المسمّى بيتبني على دور أساسي ويغيّر شوية من صلاحياته. عمره ما ياخد أكتر من الأدمن.')}</p>
        </div>
        <button type="button" onClick={() => { setForm(blank); setEditing(false) }} className="min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white" data-testid="jt-new">{L('New title', 'مسمّى جديد')}</button>
      </div>

      {form && (
        <section className="grid gap-2 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2" data-testid="jt-form">
          <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Name in Arabic', 'الاسم بالعربي')} value={form.nameAr} onChange={(e) => setForm({ ...form, nameAr: e.target.value })} />
          <input className="h-11 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Name in English', 'الاسم بالإنجليزي')} value={form.nameEn} onChange={(e) => setForm({ ...form, nameEn: e.target.value })} />
          <label className="text-sm text-slate-600">{L('Base role', 'الدور الأساسي')}
            <select className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={form.baseRole} onChange={(e) => setForm({ ...form, baseRole: e.target.value })}>
              {ROLES.map((r) => <option key={r} value={r}>{roleName(r, ar)}</option>)}
            </select>
          </label>
          <label className="text-sm text-slate-600">{L('Colour', 'اللون')}
            <input type="color" className="mt-1 h-11 w-full rounded-xl border border-slate-200 px-1" value={form.color} onChange={(e) => setForm({ ...form, color: e.target.value })} />
          </label>
          <textarea className="rounded-xl border border-slate-200 p-3 text-sm sm:col-span-2" rows={2} maxLength={1000} placeholder={L('What does this job do? (optional)', 'الوظيفة دي بتعمل إيه؟ (اختياري)')} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
          <div className="flex gap-2 sm:col-span-2">
            <button type="button" disabled={form.nameAr.trim().length < 2 || form.nameEn.trim().length < 2 || save.isPending} onClick={() => save.mutate()} className="min-h-11 rounded-xl bg-indigo-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
            <button type="button" onClick={() => setForm(null)} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm">{L('Cancel', 'إلغاء')}</button>
          </div>
          {!editing && <p className="text-xs text-slate-500 sm:col-span-2">{L('It starts exactly like the base role; change its permissions after saving.', 'بيبدأ زي الدور الأساسي بالظبط، وتغيّر صلاحياته بعد الحفظ.')}</p>}
        </section>
      )}

      <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
        <section className="space-y-2" data-testid="jt-list">
          {(titles ?? []).map((x) => (
            <button key={x.id} type="button" onClick={() => { setOpenId(x.id); setTimeout(() => document.querySelector('[data-testid="jt-detail"]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 350) }} className={`w-full rounded-2xl border bg-white p-3 text-start text-sm ${openId === x.id ? 'border-indigo-400 ring-2 ring-indigo-100' : 'border-slate-200'} ${x.isActive ? '' : 'opacity-60'}`}>
              <p className="flex items-center gap-2 font-semibold text-slate-900"><span className="h-3 w-3 shrink-0 rounded-full" style={{ backgroundColor: x.color ?? '#94a3b8' }} />{ar ? x.nameAr : x.nameEn}{!x.isActive && <span className="text-xs font-normal text-slate-500">({L('closed', 'مقفول')})</span>}</p>
              <p className="text-xs text-slate-500">{L('Based on', 'أساسه')} {roleName(x.baseRole, ar)} · {L(`${x.people} staff`, `${x.people} موظف`)}</p>
              <p className="text-xs text-slate-500">{L(`+${x.added} / −${x.removed} changes`, `+${x.added} / −${x.removed} تغيير`)}</p>
              {x.risky.length > 0 && <p className="mt-1 flex items-center gap-1 text-xs font-semibold text-amber-700"><TriangleAlert className="h-3.5 w-3.5" />{L(`${x.risky.length} sensitive extra(s)`, `${x.risky.length} صلاحية حساسة زيادة`)}</p>}
            </button>
          ))}
          {titles && titles.length === 0 && <p className="text-sm text-slate-500">{L('No titles yet.', 'مفيش مسمّيات لسه.')}</p>}
        </section>

        <section className="min-w-0 space-y-3">
          {!t && <p className="rounded-2xl border border-dashed border-slate-300 p-6 text-center text-sm text-slate-500">{L('Pick a title to see and change its permissions.', 'اختار مسمّى عشان تشوف صلاحياته وتغيّرها.')}</p>}
          {t && d && (
            <>
              <div className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="jt-detail">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="h-4 w-4 rounded-full" style={{ backgroundColor: t.color ?? '#94a3b8' }} />
                  <h2 className="text-lg font-bold text-slate-900">{ar ? t.nameAr : t.nameEn}</h2>
                  <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs text-slate-700">{L('Based on', 'أساسه')} {roleName(t.baseRole, ar)}</span>
                  <div className="ms-auto flex gap-2">
                    <button type="button" className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs" onClick={() => { setForm({ nameEn: t.nameEn, nameAr: t.nameAr, baseRole: t.baseRole, color: t.color ?? '#6366F1', description: t.description ?? '' }); setEditing(true) }}>{L('Edit', 'تعديل')}</button>
                    {t.isActive
                      ? <button disabled={close.isPending} type="button" className="min-h-9 rounded-lg border border-rose-200 px-3 text-xs text-rose-700" onClick={async () => { if (await ask(L('Close this title? (Deleted if nobody ever had it.)', 'تقفل المسمّى ده؟ (لو محدش اتحط عليه قبل كده هيتمسح.)'))) close.mutate(t.id) }}>{L('Close', 'اقفل')}</button>
                      : <button disabled={reopen.isPending} type="button" className="min-h-9 rounded-lg border border-slate-200 px-3 text-xs" onClick={() => reopen.mutate(t as T)}>{L('Open again', 'افتحه تاني')}</button>}
                  </div>
                </div>
                {t.description && <p className="mt-1 text-sm text-slate-600">{t.description}</p>}
                {d.risky.length > 0 && (
                  <p className="mt-2 flex items-start gap-1 rounded-xl bg-amber-50 p-2 text-xs text-amber-800"><TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                    {L('More than the base role in sensitive parts: ', 'أكتر من الدور الأساسي في حاجات حساسة: ')}{d.risky.map((k) => { const [r, a] = k.split(':'); return `${resourceName(r, ar)} · ${actionName(a, ar)}` }).join('، ')}
                  </p>
                )}
                <div className="mt-3">
                  <p className="text-sm font-semibold text-slate-800">{L('Staff on this title', 'الموظفين على المسمّى ده')} ({d.people.length})</p>
                  <div className="mt-1 flex flex-wrap gap-1" data-testid="jt-people">
                    {d.people.map((p) => (
                      <span key={p.id} className={`flex items-center gap-1 rounded-full bg-slate-100 px-2 py-1 text-xs ${p.isActive ? '' : 'line-through opacity-60'}`}>{p.email}
                        <button type="button" aria-label={L('Remove', 'شيل')} onClick={async () => { if (await ask(L(`Take ${p.email} off this title? They go back to the base role.`, `تشيل ${p.email} من المسمّى؟ هيرجع للدور الأساسي.`))) assign.mutate({ userId: p.id, titleId: null }) }}><X className="h-3 w-3" /></button>
                      </span>
                    ))}
                  </div>
                  {t.isActive && (
                    <div className="mt-2">
                      <input className="h-10 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder={L(`Add a ${roleName(t.baseRole, false)} (name or e-mail)…`, `ضيف ${roleName(t.baseRole, true)} (الاسم أو الإيميل)…`)} value={who} onChange={(e) => setWho(e.target.value)} />
                      {staff.map((u) => <button disabled={assign.isPending} key={u.id} type="button" onClick={() => assign.mutate({ userId: u.id, titleId: t.id })} className="mt-1 flex w-full items-center gap-2 rounded-lg p-2 text-start text-sm hover:bg-slate-50"><UserPlus className="h-4 w-4 text-indigo-600" /><b>{u.name || u.email}</b><span className="text-xs text-slate-500">{u.email}</span></button>)}
                      {who.trim().length >= 2 && users && staff.length === 0 && <p className="mt-1 text-xs text-slate-500">{L(`Only ${roleName(t.baseRole, false)} accounts can take this title.`, `المسمّى ده لحسابات ${roleName(t.baseRole, true)} بس.`)}</p>}
                    </div>
                  )}
                </div>
              </div>

              <TitleScreenNumbers titleId={t.id} />
              <TitleMenuOrder titleId={t.id} />

              <div className="flex flex-wrap items-center gap-2">
                <input className="h-10 min-w-[180px] flex-1 rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Search a part…', 'دوّر على جزء…')} value={q} onChange={(e) => setQ(e.target.value)} />
                <div className="flex rounded-xl border border-slate-200 bg-white p-0.5 text-xs">
                  {(['all', 'changed'] as const).map((f) => <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-lg px-3 py-2 ${filter === f ? 'bg-slate-900 text-white' : 'text-slate-600'}`}>{f === 'all' ? L('All', 'الكل') : L('Changed only', 'المتغيّر بس')}</button>)}
                </div>
              </div>
              <p className="text-xs text-slate-500">{L('Tap to switch. Blue ring = the title’s own (differs from the base role). 🔒 = more than an Admin, not allowed.', 'دوس عشان تقلب. الحلقة الزرقا = خاص بالمسمّى (مختلف عن الدور الأساسي). 🔒 = أكتر من الأدمن، مينفعش.')}</p>

              <div className="space-y-3" data-testid="jt-table">
                {groups.map(([cat, rows]) => (
                  <div key={cat} className="rounded-2xl border border-slate-200 bg-white">
                    <p className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-800">{categoryName(cat, ar)}</p>
                    {rows.map((r) => (
                      <div key={r.resource} className="flex flex-wrap items-center gap-2 border-b border-slate-50 px-3 py-2 last:border-0">
                        <div className="min-w-[150px] flex-1 text-sm">
                          <p className="font-medium text-slate-800">{resourceName(r.resource, ar)}</p>
                          {r.actions.some((c) => c.from === 'TITLE') && (
                            <button disabled={perm.isPending} type="button" className="flex items-center gap-1 text-xs text-indigo-700" onClick={() => perm.mutate(r.actions.filter((c) => c.from === 'TITLE').map((c) => ({ resource: r.resource, action: c.action, allowed: null })))}><RotateCcw className="h-3 w-3" />{L('Back to the base role', 'رجّع للأساسي')}</button>
                          )}
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {r.actions.map((c) => (
                            <button key={c.action} type="button" disabled={c.locked || perm.isPending} onClick={() => flip(r, c)} data-perm={`${r.resource}:${c.action}`} data-on={c.allowed ? '1' : '0'}
                              title={c.from === 'TITLE' ? L(`Base role: ${c.base ? 'yes' : 'no'}`, `الدور الأساسي: ${c.base ? 'آه' : 'لأ'}`) : undefined}
                              className={`flex min-h-9 items-center gap-1 rounded-lg px-2 text-xs font-medium ${c.locked ? 'bg-slate-50 text-slate-300' : c.allowed ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-500 line-through'} ${c.from === 'TITLE' ? 'ring-2 ring-indigo-400' : ''}`}>
                              {c.locked && <Lock className="h-3 w-3" />}{actionName(c.action, ar)}{c.risky && c.allowed && !c.base && <TriangleAlert className="h-3 w-3 text-amber-600" />}
                            </button>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ))}
                {groups.length === 0 && <p className="text-center text-sm text-slate-500">{filter === 'changed' ? L('Nothing changed yet — same as the base role.', 'مفيش تغيير لسه — زي الدور الأساسي.') : L('Nothing found.', 'مفيش نتايج.')}</p>}
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  )
}
