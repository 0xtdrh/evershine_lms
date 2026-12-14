'use client'

/**
 * Step 4 (owner 4/12): temporary permissions — give a staff member an extra permission until a date (max 30 days),
 * with a reason; it ends by itself. Super Admin + Admin (an Admin only what he has, never to himself). Every grant
 * alerts the Super Admins; the person is told when it starts and a day before it ends.
 */
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { KeyRound } from 'lucide-react'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { AccessDenied } from '@/components/AccessDenied'
import { ask } from '@/components/ui/confirm-dialog'
import { RESOURCE_META, resourceName, roleName, ACTION_AR } from '@/lib/admin/permission-labels'

type G = { id: string; user: string; role: string; resource: string; actions: string[]; startsAt: string; endsAt: string; reason: string; by: string; state: 'ACTIVE' | 'ENDED' | 'REVOKED' | 'WAITING' }
type U = { id: string; email: string; role: string; isActive: boolean; name: string }
const ACTIONS = ['read', 'create', 'update', 'approve', 'export', 'delete']
const ACTION_EN: Record<string, string> = { read: 'Read', create: 'Create', update: 'Update', approve: 'Approve', export: 'Export', delete: 'Delete' }
const STATE: Record<G['state'], [string, string, string]> = { ACTIVE: ['Running', 'شغّالة', 'bg-emerald-100 text-emerald-800'], WAITING: ['Not started', 'لسه مابدأتش', 'bg-slate-100 text-slate-700'], ENDED: ['Ended', 'خلصت', 'bg-slate-100 text-slate-500'], REVOKED: ['Stopped', 'اتوقفت', 'bg-rose-100 text-rose-700'] }
const fmt = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const inDays = (n: number) => { const d = new Date(Date.now() + n * 86_400_000); d.setMinutes(0, 0, 0); return new Date(d.getTime() - d.getTimezoneOffset() * 60_000).toISOString().slice(0, 16) }

export default function TemporaryPermissionsPage() {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const { data: session, status } = useSession()
  const role = (session?.user?.role as string) || ''
  const [query, setQuery] = useState('')
  const [user, setUser] = useState<U | null>(null)
  const [resource, setResource] = useState('')
  const [actions, setActions] = useState<string[]>(['read'])
  const [endsAt, setEndsAt] = useState(inDays(7))
  const [reason, setReason] = useState('')
  const allowed = role === 'SUPER_ADMIN' || role === 'ADMIN'
  const { data: list } = useQuery({ queryKey: ['temp-grants'], queryFn: () => fetchApi<G[]>('/api/permissions/temporary'), enabled: allowed })
  const { data: users } = useQuery({ queryKey: ['temp-users', query], queryFn: () => fetchPaginatedApi<U>(`/api/users?query=${encodeURIComponent(query)}&limit=8`), enabled: allowed && query.trim().length >= 2 })
  const give = useMutation({
    mutationFn: () => fetchApi('/api/permissions/temporary', { method: 'POST', body: JSON.stringify({ userId: user!.id, resource, actions, endsAt: new Date(endsAt).toISOString(), reason }) }),
    onSuccess: () => { notify.success(L('Given', 'اتدّت')); setUser(null); setReason(''); setQuery(''); qc.invalidateQueries({ queryKey: ['temp-grants'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const stop = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/permissions/temporary/${id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Stopped', 'اتوقفت')); qc.invalidateQueries({ queryKey: ['temp-grants'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (status !== 'loading' && !allowed) return <AccessDenied title={L('Temporary permissions', 'صلاحيات مؤقتة')} message={L('Super Admin or Admin only.', 'للسوبر أدمن والأدمن بس.')} />
  const resources = Object.keys(RESOURCE_META).sort((a, b) => resourceName(a, ar).localeCompare(resourceName(b, ar), ar ? 'ar' : 'en'))
  const staff = (users?.data ?? []).filter((u) => u.isActive && !['STUDENT', 'PARENT', 'GUARDIAN', 'SUPER_ADMIN'].includes(u.role) && u.id !== session?.user?.id)
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-3 sm:p-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><KeyRound className="h-5 w-5 text-indigo-600" /> {L('Temporary permissions', 'صلاحيات مؤقتة')}</h1>
        <p className="text-sm text-slate-500">{L('Give a staff member an extra permission until a date (30 days at most). It ends by itself; the Super Admins are told.', 'إدي موظف صلاحية زيادة لحد تاريخ معيّن (30 يوم بالكتير). بتخلص لوحدها، والسوبر أدمن بيوصله تنبيه.')}</p>
      </div>
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="temp-grant-form">
        {!user ? (
          <div>
            <input className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" placeholder={L('Find the staff member (name or e-mail)…', 'دوّر على الموظف (الاسم أو الإيميل)…')} value={query} onChange={(e) => setQuery(e.target.value)} />
            {staff.map((u) => <button key={u.id} type="button" onClick={() => setUser(u)} className="mt-1 flex w-full items-center gap-2 rounded-lg p-2 text-start text-sm hover:bg-slate-50"><b>{u.name || u.email}</b><span className="text-xs text-slate-500">{roleName(u.role, ar)}</span></button>)}
          </div>
        ) : (
          <p className="text-sm"><b>{user.name || user.email}</b> <span className="text-xs text-slate-500">{roleName(user.role, ar)}</span> <button type="button" className="ms-2 text-xs text-indigo-700" onClick={() => setUser(null)}>{L('Change', 'غيّر')}</button></p>
        )}
        <select className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" value={resource} onChange={(e) => setResource(e.target.value)}>
          <option value="">{L('Which part of the system…', 'أنهي جزء من السيستم…')}</option>
          {resources.map((r) => <option key={r} value={r}>{resourceName(r, ar)}</option>)}
        </select>
        <div className="flex flex-wrap gap-3 text-sm">
          {ACTIONS.map((a) => <label key={a} className="flex items-center gap-1"><input type="checkbox" className="h-5 w-5" checked={actions.includes(a)} onChange={(e) => setActions(e.target.checked ? [...actions, a] : actions.filter((x) => x !== a))} /> {ar ? ACTION_AR[a] : ACTION_EN[a]}</label>)}
        </div>
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <span className="text-slate-600">{L('Until', 'لحد')}</span>
          <input type="datetime-local" className="h-11 rounded-xl border border-slate-200 px-3" value={endsAt} min={inDays(0)} max={inDays(30)} onChange={(e) => setEndsAt(e.target.value)} />
          {[1, 3, 7, 14].map((n) => <button key={n} type="button" onClick={() => setEndsAt(inDays(n))} className="h-9 rounded-lg border border-slate-200 px-2 text-xs">{L(`${n} day(s)`, arCount(n, AR_NOUN.day))}</button>)}
        </div>
        <input className="h-11 w-full rounded-xl border border-slate-200 px-3 text-sm" maxLength={300} placeholder={L('Why? (e.g. the accountant is on leave)', 'ليه؟ (مثلاً المحاسب في أجازة)')} value={reason} onChange={(e) => setReason(e.target.value)} />
        <button type="button" disabled={!user || !resource || !actions.length || reason.trim().length < 3 || give.isPending} onClick={async () => { if (await ask(L(`Give ${user!.name || user!.email} this permission until ${fmt(new Date(endsAt).toISOString())}?`, `تدي ${user!.name || user!.email} الصلاحية دي لحد ${fmt(new Date(endsAt).toISOString())}؟`), { yes: L('Give', 'إدّي') })) give.mutate() }} className="min-h-11 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50">{L('Give the permission', 'إدّي الصلاحية')}</button>
      </section>
      <section className="space-y-2" data-testid="temp-grant-list">
        {(list ?? []).length === 0 && <p className="py-4 text-center text-sm text-slate-500">{L('No temporary permissions yet.', 'مفيش صلاحيات مؤقتة لسه.')}</p>}
        {(list ?? []).map((g) => (
          <div key={g.id} className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
            <div className="min-w-0 flex-1">
              <p><b>{g.user}</b> <span className="text-xs text-slate-500">{roleName(g.role, ar)}</span></p>
              <p className="text-xs text-slate-600">{resourceName(g.resource, ar)} · {g.actions.map((a) => (ar ? ACTION_AR[a] : ACTION_EN[a]) ?? a).join('، ')}</p>
              <p className="text-xs text-slate-500">{L('until', 'لحد')} {fmt(g.endsAt)} · {g.reason} · {L('by', 'من')} {g.by}</p>
            </div>
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${STATE[g.state][2]}`}>{L(STATE[g.state][0], STATE[g.state][1])}</span>
            {(g.state === 'ACTIVE' || g.state === 'WAITING') && <button disabled={stop.isPending} type="button" onClick={async () => { if (await ask(L('Stop it now?', 'توقفها دلوقتي؟'))) stop.mutate(g.id) }} className="text-xs font-semibold text-rose-600">{L('Stop now', 'وقّفها')}</button>}
          </div>
        ))}
      </section>
    </div>
  )
}
