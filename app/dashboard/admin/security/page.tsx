'use client'

/** Security part 2: two-step sign-in on / off and for which roles, idle sign-out, and each staff account's status (reset for a lost phone). Super Admin. */

import { ask } from '@/components/ui/confirm-dialog'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { ShieldCheck } from 'lucide-react'
import { MaintenanceCard } from '@/components/settings/MaintenanceCard'
import { SpeedCard } from '@/components/security/SpeedCard'

interface Settings { twoFactorEnabled: boolean; twoFactorRoles: string[]; idleMinutes: number; roleChoices: string[] }
interface CspRow { id: string; directive: string; blocked: string; page: string; count: number; lastAt: string }
interface ErrRow { id: string; kind: string; where: string; message: string; count: number; firstAt: string; lastAt: string; resolvedAt: string | null }
interface Row { id: string; email: string; role: string; totpEnabledAt: string | null; required: boolean }

const ROLE: Record<string, [string, string]> = { SUPER_ADMIN: ['Super Admin', 'Super Admin'], ADMIN: ['Admin', 'مدير'], BRANCH_MANAGER: ['Branch manager', 'مدير فرع'], ACCOUNTANT: ['Accountant', 'محاسب'], SECRETARY: ['Secretary', 'سكرتارية'], MARKETING: ['Marketing', 'تسويق'], TEACHER: ['Instructor', 'مدرب'], PARTNER_MANAGER: ['Partner managers', 'مديرين الشركاء'], PARTNER: ['Every partner account', 'كل حسابات الشركاء'] }

export default function SecuritySettingsPage() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['security-settings'], queryFn: () => fetchApi<Settings>('/api/security/settings') })
  const { data: rows } = useQuery({ queryKey: ['security-users'], queryFn: () => fetchApi<Row[]>('/api/security/two-factor/users') })
  const [f, setF] = useState<Settings | null>(null)
  useEffect(() => { if (data) setF(data) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/security/settings', { method: 'PUT', body: JSON.stringify({ twoFactorEnabled: f!.twoFactorEnabled, twoFactorRoles: f!.twoFactorRoles, idleMinutes: f!.idleMinutes }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['security-settings'] }); qc.invalidateQueries({ queryKey: ['security-users'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  const reset = useMutation({
    mutationFn: (userId: string) => fetchApi('/api/security/two-factor/users', { method: 'POST', body: JSON.stringify({ userId }) }),
    onSuccess: () => { notify.success(L('Reset. They set it up again at the next sign-in.', 'اتلغى، وهيظبطه تاني أول ما يدخل.')); qc.invalidateQueries({ queryKey: ['security-users'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  const { data: csp } = useQuery({ queryKey: ['csp-reports'], queryFn: () => fetchApi<{ enforced: boolean; rows: CspRow[] }>('/api/security/csp-report') })
  const clearCsp = useMutation({
    mutationFn: () => fetchApi('/api/security/csp-report', { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Cleared', 'اتمسح')); qc.invalidateQueries({ queryKey: ['csp-reports'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  // Phase 1 (28/11): system errors (server + screens), grouped
  const { data: errs } = useQuery({ queryKey: ['system-errors'], queryFn: () => fetchApi<{ open: number; rows: ErrRow[] }>('/api/errors') })
  const { data: permLog } = useQuery({ queryKey: ['permission-log'], queryFn: () => fetchApi<{ id: string; at: string; by: string; kind: string; en: string; ar: string }[]>('/api/security/permission-log') })
  const [permAll, setPermAll] = useState(false)
  const solve = useMutation({
    mutationFn: (body: { id: string; solved: true } | { allSolved: true }) => fetchApi('/api/errors', { method: 'PATCH', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Marked solved', 'اتعلّم إنه اتحل')); qc.invalidateQueries({ queryKey: ['system-errors'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  const when = (d: string) => new Date(d).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
  const role = (r: string) => (ROLE[r] ? L(ROLE[r][0], ROLE[r][1]) : r)
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6 text-sm">
      <h1 className="flex items-center gap-2 text-xl font-bold"><ShieldCheck className="h-5 w-5 text-indigo-600" /> {L('Sign-in security', 'أمان الدخول')}</h1>
      {f && (
        <Card><CardContent className="space-y-4 pt-4">
          <label className="flex items-center gap-2 font-semibold"><input type="checkbox" checked={f.twoFactorEnabled} onChange={(e) => setF({ ...f, twoFactorEnabled: e.target.checked })} /> {L('Two-step sign-in is ON (code from a phone app)', 'التحقق بخطوتين شغال (كود من تطبيق على الموبايل)')}</label>
          <div className={f.twoFactorEnabled ? '' : 'opacity-50'}>
            <p className="mb-1 text-xs text-slate-500">{L('Must use it (others can turn it on for themselves):', 'لازم يستخدموه (الباقيين يقدروا يشغّلوه لنفسهم):')}</p>
            <div className="flex flex-wrap gap-3">
              {f.roleChoices.map((r) => (
                <label key={r} className="flex items-center gap-1"><input type="checkbox" disabled={!f.twoFactorEnabled} checked={f.twoFactorRoles.includes(r)} onChange={(e) => setF({ ...f, twoFactorRoles: e.target.checked ? [...f.twoFactorRoles, r] : f.twoFactorRoles.filter((x) => x !== r) })} /> {role(r)}</label>
              ))}
            </div>
          </div>
          <label className="block space-y-1"><span className="block text-xs text-slate-500">{L('Sign staff out after this many minutes with no use (0 = never). Families are never signed out this way.', 'خروج الموظف بعد الدقايق دي من غير استخدام (0 = أبدًا). الأهالي مش بيخرجوا كده.')}</span>
            <Input type="number" min={0} max={720} className="h-9 w-28" value={f.idleMinutes} onChange={(e) => setF({ ...f, idleMinutes: Number(e.target.value) })} /></label>
          {!f.twoFactorEnabled && <p className="text-xs font-semibold text-rose-700">{L('With it off, a stolen password is enough to open any account.', 'وهو مقفول، الباسورد المسروق كفاية يفتح أي حساب.')}</p>}
          <div className="flex flex-wrap gap-2"><Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button><Link href="/setup-2fa"><Button variant="outline">{L('My two-step sign-in', 'التحقق بخطوتين بتاعي')}</Button></Link></div>
        </CardContent></Card>
      )}
      <div className="space-y-2">
        <h2 className="text-base font-semibold">{L('Staff accounts', 'حسابات الموظفين')}</h2>
        {(rows ?? []).map((r) => (
          <div key={r.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3">
            <div><p className="font-medium" dir="ltr">{r.email}</p><p className="text-xs text-slate-500">{role(r.role)}</p></div>
            <div className="flex items-center gap-2">
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${r.totpEnabledAt ? 'bg-emerald-100 text-emerald-800' : r.required ? 'bg-amber-100 text-amber-800' : 'bg-slate-100 text-slate-600'}`}>
                {r.totpEnabledAt ? L('On', 'شغال') : r.required ? L('Will set up at next sign-in', 'هيظبطه أول ما يدخل') : L('Off', 'مقفول')}
              </span>
              {r.totpEnabledAt && <Button size="sm" variant="outline" disabled={reset.isPending} onClick={async () => { if ((await ask(L('Reset two-step sign-in for this account (lost phone)?', 'تلغي التحقق بخطوتين للحساب ده (موبايل ضاع)؟')))) reset.mutate(r.id) }}>{L('Reset', 'إلغاء')}</Button>}
            </div>
          </div>
        ))}
      </div>
      <MaintenanceCard />
      {permLog && (
        <Card id="permission-log"><CardContent className="space-y-2 pt-4">
          <h2 className="text-base font-semibold">{L('Permission changes', 'سجل تغيير الصلاحيات')}</h2>
          <p className="text-xs text-slate-500">{L('Who changed which permission or role, and when. Super Admins are also told at once.', 'مين غيّر أنهي صلاحية أو دور وإمتى. السوبر أدمن بيتبلّغ كمان على طول.')}</p>
          {permLog.length === 0 && <p className="text-sm text-slate-500">{L('No changes yet.', 'لسه مفيش تغييرات.')}</p>}
          {(permAll ? permLog : permLog.slice(0, 8)).map((r) => (
            <div key={r.id} className="rounded-lg border border-slate-200 p-2 text-sm">
              <p className="font-medium">{L(r.en, r.ar)}</p>
              <p className="text-xs text-slate-500">{({ ROLE_RULE: L('Role permissions', 'صلاحيات دور'), PERSON_RULE: L("A person's permissions", 'صلاحيات شخص'), PLACE_RULE: L("A place's permissions", 'صلاحيات فرع'), ROLE: L('Role changed', 'الدور اتغير') } as Record<string, string>)[r.kind]} · {r.by} · {new Date(r.at).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</p>
            </div>
          ))}
          {permLog.length > 8 && <Button size="sm" variant="outline" onClick={() => setPermAll(!permAll)}>{permAll ? L('Less', 'أقل') : L(`Show all (${permLog.length})`, `اعرض الكل (${permLog.length})`)}</Button>}
        </CardContent></Card>
      )}
      <SpeedCard />
      {errs && (
        <Card id="errors"><CardContent className="space-y-3 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-semibold">{L('System errors', 'أخطاء السيستم')} {errs.open > 0 && <span className="ms-1 rounded-full bg-rose-100 px-2 py-0.5 text-xs text-rose-700">{errs.open}</span>}</h2>
            {errs.open > 1 && <Button size="sm" variant="outline" disabled={solve.isPending} onClick={async () => { if (await ask(L('Mark every open error as solved?', 'تعلّم كل الأخطاء المفتوحة إنها اتحلّت؟'))) solve.mutate({ allSolved: true }) }}>{L('All solved', 'كلهم اتحلّوا')}</Button>}
          </div>
          <p className="text-xs text-slate-600">{L('Errors on the server or on a screen, grouped (the same error counts up). You get a notification the first time and again at most every 6 hours. Send the text to Claude to fix it, then press «Solved»; if it happens again it opens again.', 'الأخطاء اللي حصلت في السيرفر أو في شاشة، متجمّعة (نفس الخطأ بيزوّد العدد). بيوصلك إشعار أول مرة وبعدها مرة كل 6 ساعات بالكتير. ابعت النص لـ Claude يصلّحه، وبعدين دوس «اتحل»؛ ولو رجع تاني بيتفتح لوحده.')}</p>
          {errs.rows.length === 0 ? <p className="text-xs text-emerald-700">{L('No errors.', 'مفيش أخطاء.')}</p> : (
            <div className="space-y-2">{errs.rows.map((r) => (
              <div key={r.id} className={`rounded-lg border p-2 ${r.resolvedAt ? 'border-slate-100 opacity-60' : 'border-rose-200 bg-rose-50/50'}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-slate-800"><span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px]">{r.kind === 'CLIENT' ? L('screen', 'شاشة') : L('server', 'سيرفر')}</span> <span dir="ltr">{r.where}</span></p>
                  <span className="text-[11px] text-slate-500">{L(`${r.count} times`, `${r.count} مرة`)} · {L('last', 'آخر مرة')} {when(r.lastAt)}</span>
                </div>
                <p className="mt-1 break-all font-mono text-[11px] text-slate-700" dir="ltr">{r.message}</p>
                <div className="mt-1 flex flex-wrap gap-2">
                  <Button size="sm" variant="ghost" className="h-7 text-xs" onClick={() => { navigator.clipboard.writeText(`${r.kind} ${r.where}
${r.message}
(${r.count}x, ${r.firstAt} → ${r.lastAt})`).then(() => notify.success(L('Copied', 'اتنسخ'))) }}>{L('Copy', 'انسخ')}</Button>
                  {/* S56 (owner): send it ready-made on WhatsApp / e-mail instead of copy + paste */}
                  <a className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-emerald-700 hover:bg-emerald-50" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`TechNova error\n${r.kind} ${r.where}\n${r.message}\n(${r.count}x, ${r.firstAt} → ${r.lastAt})`)}`}>{L('WhatsApp', 'واتساب')}</a>
                  <a className="inline-flex h-7 items-center rounded-md px-2 text-xs font-medium text-blue-700 hover:bg-blue-50" href={`mailto:?subject=${encodeURIComponent(`TechNova error: ${r.where}`)}&body=${encodeURIComponent(`${r.kind} ${r.where}\n${r.message}\n(${r.count}x, ${r.firstAt} → ${r.lastAt})`)}`}>{L('E-mail', 'إيميل')}</a>
                  {r.resolvedAt ? <span className="text-[11px] text-emerald-700">✓ {L('solved', 'اتحل')} {when(r.resolvedAt)}</span> : <Button size="sm" className="h-7 text-xs" disabled={solve.isPending} onClick={() => solve.mutate({ id: r.id, solved: true })}>{L('Solved', 'اتحل')}</Button>}
                </div>
              </div>
            ))}</div>
          )}
        </CardContent></Card>
      )}
      {csp && (
        <Card><CardContent className="space-y-3 pt-4">
          <h2 className="text-base font-semibold">{L('Browser protection (CSP)', 'حماية المتصفح (CSP)')}</h2>
          <p className="text-xs text-slate-600">{csp.enforced
            ? L('ON: pages refuse scripts and connections from sites not on the allowed list. Anything below was blocked.', 'شغالة: الصفحات بترفض أي كود أو اتصال من موقع مش في القايمة المسموحة. اللي تحت ده اتمنع.')
            : L('WATCH mode: nothing is blocked yet; the browser only reports what would be blocked. When this list stays empty for a while of normal use, it can be switched on (host setting CSP_ENFORCE=1).', 'وضع المراقبة: لسه مفيش حاجة بتتمنع، المتصفح بيبلّغ بس عن اللي كان هيتمنع. لما القايمة دي تفضل فاضية فترة استخدام عادي، نشغّلها (إعداد CSP_ENFORCE=1 على السيرفر).')}</p>
          {csp.rows.length === 0 ? <p className="text-xs text-emerald-700">{L('No reports.', 'مفيش تقارير.')}</p> : (
            <div className="overflow-x-auto"><table className="w-full text-xs"><thead><tr className="text-slate-500"><th className="p-1 text-start">{L('Rule', 'القاعدة')}</th><th className="p-1 text-start">{L('Blocked', 'الممنوع')}</th><th className="p-1 text-start">{L('Page', 'الصفحة')}</th><th className="p-1 text-start">{L('Times', 'مرات')}</th><th className="p-1 text-start">{L('Last', 'آخر مرة')}</th></tr></thead>
              <tbody>{csp.rows.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="p-1" dir="ltr">{r.directive}</td><td className="p-1 break-all" dir="ltr">{r.blocked || '-'}</td><td className="p-1 break-all" dir="ltr">{r.page}</td><td className="p-1">{r.count}</td><td className="p-1" dir="ltr">{new Date(r.lastAt).toLocaleString('ar-EG-u-nu-latn', { timeZone: 'Africa/Cairo' })}</td></tr>)}</tbody></table></div>
          )}
          {csp.rows.length > 0 && <Button size="sm" variant="outline" disabled={clearCsp.isPending} onClick={() => clearCsp.mutate()}>{L('Clear the list', 'امسح القايمة')}</Button>}
        </CardContent></Card>
      )}
    </div>
  )
}
