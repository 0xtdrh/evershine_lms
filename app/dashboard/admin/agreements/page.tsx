'use client'

/** Agreements centre: write the agreements, publish versions, see who accepted, remind, export. */

import { useMyPermissions } from '@/hooks/use-my-permissions'
import { GroupRulesEditor } from '@/components/rules/GroupRulesEditor'
import { AdmissionRulesEditor } from '@/components/rules/AdmissionRulesEditor'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { keyFromTitle } from '@/lib/ids/auto-code'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Bell, Download, FileSignature, Loader2, Plus, Users } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'

interface Agreement {
  id: string; key: string; titleEn: string; titleAr: string; bodyEn: string; bodyAr: string; audience: 'PARENT' | 'STUDENT' | 'STAFF' | 'PARTNER'
  mandatory: boolean; isActive: boolean; isPublic: boolean; photosFrom: number | null; publishFrom: number | null; version: number; graceDays: number; sortOrder: number; acceptedCurrent: number; publishedAt: string
}
interface Status { agreement: { titleEn: string; version: number }; accepted: number; pending: number; rows: { userId: string; name: string; role: string; contact: string; acceptedAt: string | null; device: string | null }[] }

const AUD: Record<string, [string, string]> = { PARENT: ['Parents', 'أولياء الأمور'], STUDENT: ['Students', 'الطلبة'], STAFF: ['Staff', 'الموظفين'], PARTNER: ['Partner managers (portal)', 'مديري الشركاء (البوابة)'] }
const blank = { key: '', audience: 'PARENT' as const, titleEn: '', titleAr: '', bodyEn: '', bodyAr: '', mandatory: true, isActive: false, isPublic: false, photos: false, publish: false, graceDays: 0, sortOrder: 10 }

function Editor({ a, onClose, takenKeys }: { a: Agreement | null; onClose: () => void; takenKeys: string[] }) {
  const qc = useQueryClient()
  // the key is filled in from the English title until someone types their own (owner 2026-10-30)
  const [keyTouched, setKeyTouched] = useState(false)
  const [f, setF] = useState(a ? { key: a.key, audience: a.audience, titleEn: a.titleEn, titleAr: a.titleAr, bodyEn: a.bodyEn, bodyAr: a.bodyAr, mandatory: a.mandatory, isActive: a.isActive, isPublic: a.isPublic, photos: a.photosFrom != null, publish: a.publishFrom != null, graceDays: a.graceDays, sortOrder: a.sortOrder } : blank)
  const save = useMutation({
    mutationFn: () => a
      ? fetchApi(`/api/agreements/${a.id}`, { method: 'PATCH', body: JSON.stringify({ ...f, key: undefined }) })
      : fetchApi('/api/agreements', { method: 'POST', body: JSON.stringify(f) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['agreements'] }); onClose() },
    onError: (e: Error) => notify.error(e.message),
  })
  const textChanged = !!a && (f.titleEn !== a.titleEn || f.titleAr !== a.titleAr || f.bodyEn !== a.bodyEn || f.bodyAr !== a.bodyAr)
  return (
    <div className="space-y-3 text-sm">
      <div className="grid gap-2 sm:grid-cols-3">
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('Key', 'المفتاح')}</span><Input value={f.key} disabled={!!a} onChange={(e) => { setKeyTouched(true); setF({ ...f, key: e.target.value }) }} placeholder={L('Filled in from the English title', 'بيتملى لوحده من العنوان الإنجليزي')} /></label>
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('For', 'لمين')}</span>
          <Select value={f.audience} onValueChange={(v) => setF({ ...f, audience: v as typeof f.audience })} disabled={!!a}>
            <SelectTrigger><SelectValue /></SelectTrigger>
            <SelectContent>{Object.entries(AUD).map(([k, l]) => <SelectItem key={k} value={k}>{L(l[0], l[1])}</SelectItem>)}</SelectContent>
          </Select>
        </label>
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('Grace days after a new version', 'أيام سماح بعد النسخة الجديدة')}</span><Input type="number" min={0} max={60} value={f.graceDays} onChange={(e) => setF({ ...f, graceDays: Number(e.target.value) || 0 })} /></label>
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('Title (English)', 'العنوان (إنجليزي)')}</span><Input value={f.titleEn} onChange={(e) => setF({ ...f, titleEn: e.target.value, ...(!a && !keyTouched && { key: e.target.value.trim() ? keyFromTitle(e.target.value, takenKeys) : '' }) })} /></label>
        <label className="space-y-1" dir="rtl"><span className="text-xs text-slate-500">العنوان (عربي)</span><Input value={f.titleAr} onChange={(e) => setF({ ...f, titleAr: e.target.value })} /></label>
        <label className="space-y-1"><span className="text-xs text-slate-500">{L('Text (English)', 'النص (إنجليزي)')}</span><textarea className="min-h-[220px] w-full rounded-md border border-slate-200 bg-white p-2" value={f.bodyEn} onChange={(e) => setF({ ...f, bodyEn: e.target.value })} /></label>
        <label className="space-y-1" dir="rtl"><span className="text-xs text-slate-500">النص (عربي)</span><textarea className="min-h-[220px] w-full rounded-md border border-slate-200 bg-white p-2" value={f.bodyAr} onChange={(e) => setF({ ...f, bodyAr: e.target.value })} /></label>
      </div>
      <div className="flex flex-wrap items-center gap-4">
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.isActive} onChange={(e) => setF({ ...f, isActive: e.target.checked })} /> {L('Switched on (shown to users)', 'شغالة (بتظهر للمستخدمين)')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.mandatory} onChange={(e) => setF({ ...f, mandatory: e.target.checked })} /> {L('Mandatory (blocks the portal until accepted)', 'إجبارية (بتقفل البوابة لحد الموافقة)')}</label>
        <label className="flex items-center gap-2"><input type="checkbox" checked={f.isPublic} onChange={(e) => setF({ ...f, isPublic: e.target.checked })} /> {L('Public page (anyone can read it at /policies/', 'صفحة عامة (أي حد يقدر يقراها على /policies/')}{f.key || 'key'}{L(', e.g. for Paymob)', '، مثلاً علشان Paymob)')}</label>
      </div>
      {f.audience === 'PARENT' && (
        <div className="space-y-1 rounded-xl border border-slate-200 p-3" data-testid="agreement-photos">
          <label className="flex min-h-10 items-center gap-2"><input type="checkbox" checked={f.photos} onChange={(e) => setF({ ...f, photos: e.target.checked, publish: e.target.checked && f.publish })} /> {L('The text says we take photos of the sessions: accepting it = yes to the album', 'النص فيه تصوير الحصص: الموافقة عليه = موافقة على الألبوم')}</label>
          <label className={`flex min-h-10 items-center gap-2 ${f.photos ? '' : 'opacity-50'}`}><input type="checkbox" checked={f.publish} disabled={!f.photos} onChange={(e) => setF({ ...f, publish: e.target.checked })} /> {L('The text says we publish the photos on our pages: accepting it = yes to publishing', 'النص فيه نشر الصور على صفحاتنا: الموافقة عليه = موافقة على النشر')}</label>
          <p className="text-xs text-slate-500">{L('Counts only while the policy is switched on, and only for families who accepted the text from now on. Have a lawyer read it first.', 'بتتحسب والسياسة شغالة بس، ومن اللي وافقوا على النص من دلوقتي. خلّي محامي يراجعه الأول.')}</p>
        </div>
      )}
      {textChanged && <p className="rounded bg-amber-50 p-2 text-xs text-amber-800">{L('You changed the text: saving publishes version', 'انت غيّرت النص: الحفظ هينشر النسخة')} {a!.version + 1} {L('and everyone must accept again', 'والكل لازم يوافق تاني')}{f.graceDays ? ` (within ${f.graceDays} day(s))` : ''}.</p>}
      <div className="flex justify-end gap-2">
        <Button variant="outline" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button>
        <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>
      </div>
    </div>
  )
}

function StatusView({ id, canRemind }: { id: string; canRemind: boolean }) {
  const [show, setShow] = useState<'pending' | 'accepted'>('pending')
  const { data } = useQuery({ queryKey: ['agreement-status', id], queryFn: () => fetchApi<Status>(`/api/agreements/${id}`) })
  const remind = useMutation({
    mutationFn: () => fetchApi<{ reminded: number }>(`/api/agreements/${id}`, { method: 'POST', body: JSON.stringify({ action: 'remind' }) }),
    onSuccess: (r) => notify.success(L(`Reminder sent to ${r.reminded}`, `التذكير اتبعت لـ ${r.reminded}`)),
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  const rows = data.rows.filter((r) => (show === 'pending' ? !r.acceptedAt : !!r.acceptedAt))
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-2">
        <Button size="sm" variant={show === 'pending' ? 'default' : 'outline'} onClick={() => setShow('pending')}>{L('Pending (', 'مستنيين (')}{data.pending})</Button>
        <Button size="sm" variant={show === 'accepted' ? 'default' : 'outline'} onClick={() => setShow('accepted')}>{L('Accepted (', 'وافقوا (')}{data.accepted})</Button>
        {canRemind && data.pending > 0 && <Button size="sm" variant="outline" className="gap-1" onClick={() => remind.mutate()} disabled={remind.isPending}><Bell className="h-4 w-4" /> {L('Remind pending', 'فكّر اللي مستنيين')}</Button>}
        <Button size="sm" variant="ghost" className="gap-1" asChild><a href={`/api/agreements/${id}?format=csv`}><Download className="h-4 w-4" /> {L('Export', 'تصدير')}</a></Button>
      </div>
      <div className="max-h-[50vh] space-y-1 overflow-y-auto">
        {rows.map((r) => (
          <div key={r.userId} className="flex flex-wrap justify-between gap-2 rounded border border-slate-100 px-2 py-1.5">
            <span>{r.name} <span className="text-xs text-slate-400">{r.contact}</span></span>
            <span className="text-xs text-slate-500">{r.acceptedAt ? new Date(r.acceptedAt).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn')) : L('not yet', 'لسه')}</span>
          </div>
        ))}
        {!rows.length && <p className="text-slate-500">{L('Nobody.', 'ولا حد.')}</p>}
      </div>
    </div>
  )
}

export default function AgreementsPage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const role = session?.user?.role
  const { can, ready: permsReady } = useMyPermissions() // effective permissions (Permissions page + overrides)
  const allowed = can('agreements', 'read')
  const canEdit = can('agreements', 'update')
  const [edit, setEdit] = useState<Agreement | 'new' | null>(null)
  const [status, setStatus] = useState<string | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['agreements'], queryFn: () => fetchApi<Agreement[]>('/api/agreements'), enabled: allowed })
  if (!role) return null
  if (role && !permsReady) return null
  if (!allowed) return <AccessDenied title={L('Agreements', 'الاتفاقيات')} message="You don't have access to agreements." />
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><FileSignature className="h-7 w-7 text-indigo-600" /> {L('Agreements', 'الاتفاقيات')}</h1>
          <p className="mt-1 text-sm text-slate-500">
            {L('What parents, students and staff must accept. Switched-on mandatory agreements block the portal until accepted. Changing a text publishes a new version that everyone accepts again. The starting texts are DRAFTS — review them (ideally with a lawyer) before switching them on.', 'اللي أولياء الأمور والطلاب والموظفين لازم يوافقوا عليه. الاتفاقيات الإجبارية الشغالة بتقفل البوابة لحد الموافقة. تغيير النص بينشر نسخة جديدة والكل بيوافق تاني. النصوص الأولى مسودات — راجعها (ويُفضّل مع محامي) قبل ما تشغّلها.')}
          </p>
        </div>
        {can('agreements', 'create') && <Button className="gap-1" onClick={() => setEdit('new')}><Plus className="h-4 w-4" /> {L('New agreement', 'اتفاقية جديدة')}</Button>}
      </div>
      {isLoading ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {(data ?? []).map((a) => (
            <Card key={a.id} className={a.isActive ? '' : 'opacity-75'}>
              <CardHeader className="pb-2">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
                  <span>{L(a.titleEn, a.titleAr || a.titleEn)}{/* S1041: the other language only on the English screen (the Arabic one shows Arabic only) */}{L(a.titleAr, '') && <span className="text-sm font-normal text-slate-400"> · {a.titleAr}</span>}</span>
                  <span className={`rounded-full border px-2 py-0.5 text-xs ${a.isActive ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>{a.isActive ? L('On', 'شغالة') : L('Off', 'مقفولة')}</span>
                </CardTitle>
                <CardDescription>{AUD[a.audience] ? L(AUD[a.audience][0], AUD[a.audience][1]) : a.audience} {L('· version', '· نسخة')} {a.version} · {a.mandatory ? L('mandatory', 'لازم الموافقة') : L('optional', 'اختيارية')}{a.isPublic ? L(' · public page', ' · على صفحة عامة') : ''} · {a.acceptedCurrent} {L('accepted this version', 'وافقوا على النسخة دي')}</CardDescription>
              </CardHeader>
              <CardContent className="flex flex-wrap gap-2">
                {canEdit && <Button size="sm" variant="outline" onClick={() => setEdit(a)}>{L('Edit', 'تعديل')}</Button>}
                <Button size="sm" variant="outline" className="gap-1" onClick={() => setStatus(a.id)}><Users className="h-4 w-4" /> {L('Who accepted', 'مين وافق')}</Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
      <GroupRulesEditor canEdit={canEdit} />
      <AdmissionRulesEditor canEdit={canEdit} />
      <p className="text-xs text-slate-500">{L('Public policies (ticked "Public page") are at', 'السياسات العامة (اللي عليها «صفحة عامة») موجودة على')} <a className="text-indigo-700 hover:underline" href="/policies" target="_blank" rel="noopener">/policies</a> {L('— no login needed (Paymob asks for the refund policy and the terms on the website).', '— من غير تسجيل دخول (Paymob بيطلب سياسة الاسترداد والشروط على الموقع).')}</p>
      <Dialog open={!!edit} onOpenChange={(o) => { if (!o) setEdit(null) }}>
        <DialogContent className="max-h-[92vh] sm:max-w-4xl overflow-y-auto">
          <DialogHeader><DialogTitle>{edit === 'new' ? L('New agreement', 'اتفاقية جديدة') : L('Edit agreement', 'عدّل الاتفاقية')}</DialogTitle></DialogHeader>
          {edit && <Editor a={edit === 'new' ? null : edit} onClose={() => setEdit(null)} takenKeys={(data ?? []).map((x) => x.key)} />}
        </DialogContent>
      </Dialog>
      <Dialog open={!!status} onOpenChange={(o) => { if (!o) setStatus(null) }}>
        <DialogContent className="sm:max-w-2xl">
          <DialogHeader><DialogTitle>{L('Who accepted the current version', 'مين وافق على النسخة الحالية')}</DialogTitle></DialogHeader>
          {status && <StatusView id={status} canRemind={canEdit} />}
        </DialogContent>
      </Dialog>
    </div>
  )
}
