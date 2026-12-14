'use client'

import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { roleName } from '@/lib/admin/permission-labels'
import { PlacePeople } from '@/components/places/PlacePeople'
import { PlacePrograms } from '@/components/places/PlacePrograms'
import { PlaceRooms } from '@/components/places/PlaceRooms'
import { useEffect, useState } from 'react'
import { use } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ArrowLeft, Building2, Loader2, MapPin, Phone, MessageCircle, Clock, Users, Pencil } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { safeHref } from '@/lib/validation/web-url'
import { GOVERNORATES, cityLabel, governorate } from '@/lib/places/egypt'

/** «-» = nobody wrote it yet (a partner place is made with its name only). */
const written = (v: string | null | undefined) => (v && v.trim() !== '-' ? v.trim() : '')

interface Profile {
  campus: {
    id: string; name: string; code: string; address: string; phone: string; email: string
    mapUrl: string | null; whatsapp: string | null; workingHours: string | null; roomsCount: number | null
    governorate?: string | null; city?: string | null; kind?: string; openToPublic?: boolean
    maxStudents: number | null; managerUserId: string | null; profileNotes: string | null; isActive: boolean; manager: string | null; principalName?: string | null
  }
  team: {
    staff: { userId: string; name: string; role: string; email: string; department: string | null }[]
    instructors: { id: string; name: string; designation: string; phone: string }[]
  }
  stats: { activeGroups: number; activeStudents: number; monthIncome: number; overdueInvoices: number; waiting: number; fullness: number | null; prepaid?: number }
}

const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 0 })} ${L('EGP', 'ج.م')}`

/** Branch profile: details, team and live numbers (phase A). */
export default function CampusProfilePage({ params }: { params: Promise<{ id: string }> }) {
  const ar = useI18n().locale === 'ar' // names follow the screen language
  const { id } = use(params)
  const qc = useQueryClient()
  const { data: session } = useSession()
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  const canEdit = !!perms?.permissions?.campuses?.includes('update')
  const { data, isLoading, error } = useQuery({ queryKey: ['campus-profile', id], queryFn: () => fetchApi<Profile>(`/api/campuses/${id}/profile`) })
  const [editing, setEditing] = useState(false)
  const [form, setForm] = useState<Record<string, string>>({})
  useEffect(() => {
    if (!data) return
    const c = data.campus
    setForm({
      address: written(c.address), phone: written(c.phone), email: written(c.email), mapUrl: c.mapUrl ?? '', whatsapp: c.whatsapp ?? '', workingHours: c.workingHours ?? '',
      roomsCount: c.roomsCount == null ? '' : String(c.roomsCount), maxStudents: c.maxStudents == null ? '' : String(c.maxStudents),
      managerUserId: c.managerUserId ?? '', profileNotes: c.profileNotes ?? '', governorate: c.governorate ?? '', city: c.city ?? '', openToPublic: c.openToPublic ? '1' : '',
    })
  }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/campuses/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({
        // a partner place starts with «-» for what nobody wrote yet: an unchanged field is not sent, or nothing on this form could ever be saved (14/12)
        ...Object.fromEntries((['address', 'phone', 'email'] as const).filter((k) => (form[k] ?? '').trim() !== written(data?.campus[k])).map((k) => [k, (form[k] ?? '').trim()])),
        mapUrl: form.mapUrl, whatsapp: form.whatsapp, workingHours: form.workingHours, profileNotes: form.profileNotes,
        managerUserId: form.managerUserId,
        governorate: form.governorate || null, city: form.city || null,
        ...(data?.campus.kind === 'PARTNER' ? { openToPublic: form.openToPublic === '1' } : {}),
        roomsCount: form.roomsCount ? Number(form.roomsCount) : null,
        maxStudents: form.maxStudents ? Number(form.maxStudents) : null,
      }),
    }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setEditing(false); qc.invalidateQueries({ queryKey: ['campus-profile', id] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not save', 'ماتحفظش')),
  })
  const f = (k: string) => ({ value: form[k] ?? '', onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => setForm({ ...form, [k]: e.target.value }) })

  if (isLoading) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  if (error || !data) return <p className="text-sm text-rose-600">{(error as Error)?.message ?? L('Not found', 'مش موجود')}</p>
  const c = data.campus
  const s = data.stats
  const tiles: [string, string, string][] = [
    [L('Active groups', 'جروبات شغالة'), String(s.activeGroups), 'text-indigo-700'],
    [L('Active students', 'طلاب شغالين'), String(s.activeStudents), 'text-indigo-700'],
    [L('Income this month', 'دخل الشهر'), money(s.monthIncome), 'text-emerald-700'],
    [L('Overdue invoices', 'فواتير متأخرة'), String(s.overdueInvoices), s.overdueInvoices ? 'text-rose-700' : 'text-slate-700'],
    [L('Waiting list', 'قايمة الانتظار'), String(s.waiting), s.waiting ? 'text-amber-700' : 'text-slate-700'],
    [L('Branch fullness', 'الفرع مليان'), s.fullness == null ? '—' : `${s.fullness}%`, 'text-slate-700'],
    [L('Prepaid (wallets)', 'رصيد المحافظ'), money(s.prepaid ?? 0), 'text-indigo-700'],
  ]

  return (
    <div className="space-y-4">
      <Link href="/dashboard/campuses" className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800"><ArrowLeft className="h-4 w-4 rtl:rotate-180" /> {L('Branches', 'الفروع')}</Link>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Building2 className="h-5 w-5 text-indigo-600" /> {c.name} <span className="text-sm font-normal text-slate-500">{c.code}</span></h1>
        {canEdit && !editing && <Button size="sm" variant="outline" className="gap-1.5" onClick={() => setEditing(true)}><Pencil className="h-3.5 w-3.5" /> {L('Edit details', 'عدّل البيانات')}</Button>}
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
        {tiles.map(([label, value, tone]) => (
          <Card key={label}><CardContent className="p-3"><p className="text-xs text-slate-500">{label}</p><p className={`text-lg font-bold ${tone}`}>{value}</p></CardContent></Card>
        ))}
      </div>

      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Details', 'البيانات')}</CardTitle></CardHeader>
        <CardContent className="text-sm">
          {!editing ? (
            <div className="grid gap-2 md:grid-cols-2">
              <p className="flex items-start gap-2"><MapPin className="mt-0.5 h-4 w-4 text-slate-400" /> {written(c.address) || L('No address yet', 'لسه مفيش عنوان')}{c.city ? ` · ${cityLabel(c.city, ar)}` : ''}{c.mapUrl && <a href={safeHref(c.mapUrl)} target="_blank" rel="noreferrer" className="ml-1 text-indigo-600 underline">{L('map', 'الخريطة')}</a>}</p>
              <p className="flex items-center gap-2"><Phone className="h-4 w-4 text-slate-400" /> {[written(c.phone), written(c.email)].filter(Boolean).join(' · ') || L('No phone yet', 'لسه مفيش تليفون')}</p>
              {c.kind === 'PARTNER' && <p className="flex items-center gap-2"><Users className="h-4 w-4 text-slate-400" /> {c.openToPublic ? L('Open to the public: shown in registration for its city', 'مفتوح للجمهور: بيظهر في التسجيل لعائلات مدينته') : L('Only through its own link', 'التسجيل من اللينك الخاص بيه بس')}</p>}
              <p className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-slate-400" /> {c.whatsapp ?? '—'}</p>
              <p className="flex items-start gap-2"><Clock className="mt-0.5 h-4 w-4 text-slate-400" /> <span className="whitespace-pre-wrap">{c.workingHours ?? '—'}</span></p>
              {/* S02 (12/12): nothing set = nothing shown (it read «— قاعة · لحد — طالب»); Arabic counts */}
              {(c.roomsCount != null || c.maxStudents != null) && (
                <p className="flex items-center gap-2"><Users className="h-4 w-4 text-slate-400" />
                  {[c.roomsCount != null ? L(`${c.roomsCount} rooms`, arCount(c.roomsCount, AR_NOUN.room)) : null,
                    c.maxStudents != null ? L(`up to ${c.maxStudents} students`, `لحد ${arCount(c.maxStudents, AR_NOUN.student)}`) : null].filter(Boolean).join(' · ')}
                </p>
              )}
              <p>{L('Branch manager:', 'مدير الفرع:')} <strong>{c.manager ?? c.principalName ?? '—'}</strong></p>
              {c.profileNotes && <p className="whitespace-pre-wrap text-slate-600 md:col-span-2">{c.profileNotes}</p>}
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="space-y-1 md:col-span-2"><Label>{L('Address', 'العنوان')}</Label><Input {...f('address')} /></div>
              <div className="space-y-1"><Label>{L('Phone', 'التليفون')}</Label><Input {...f('phone')} /></div>
              <div className="space-y-1"><Label>{L('Email', 'الإيميل')}</Label><Input {...f('email')} /></div>
              <div className="space-y-1"><Label>WhatsApp</Label><Input {...f('whatsapp')} placeholder="01xxxxxxxxx" /></div>
              <div className="space-y-1"><Label>{L('Map link', 'لينك الخريطة')}</Label><Input {...f('mapUrl')} placeholder="https://maps.google.com/..." /></div>
              <div className="space-y-1"><Label htmlFor="br-gov">{L('Governorate', 'المحافظة')}</Label>
                <select id="br-gov" className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.governorate ?? ''} onChange={(e) => setForm({ ...form, governorate: e.target.value, city: '' })}>
                  <option value="">—</option>{GOVERNORATES.map((g) => <option key={g.key} value={g.key}>{L(g.en, g.ar)}</option>)}
                </select></div>
              <div className="space-y-1"><Label htmlFor="br-city">{L('City (families of this city see this branch)', 'المدينة (عائلات المدينة دي هتشوف الفرع ده)')}</Label>
                <select id="br-city" className="h-10 w-full rounded-md border border-slate-200 bg-white px-3 text-sm" value={form.city ?? ''} disabled={!form.governorate} onChange={(e) => setForm({ ...form, city: e.target.value })}>
                  <option value="">—</option>{(governorate(form.governorate)?.cities ?? []).map((x) => <option key={x.key} value={x.key}>{L(x.en, x.ar)}</option>)}
                </select></div>
              {c.kind === 'PARTNER' && (
                <label className="flex items-start gap-2 rounded-lg border border-slate-200 p-3 md:col-span-2">
                  <input type="checkbox" className="mt-1 h-4 w-4" checked={form.openToPublic === '1'} onChange={(e) => setForm({ ...form, openToPublic: e.target.checked ? '1' : '' })} />
                  <span><span className="block font-semibold">{L('Open to the public', 'مفتوح للجمهور')}</span>
                  <span className="block text-xs text-slate-500">{L('Any family of this city sees its groups in registration. Off = only through the place’s own link (a school for its own students).', 'أي عيلة من المدينة دي هتشوف جروباته في التسجيل. مقفول = التسجيل من اللينك الخاص بالمكان بس (زي مدرسة لطلابها).')}</span></span>
                </label>
              )}
              <div className="space-y-1"><Label>{L('Rooms', 'القاعات')}</Label><Input type="number" min={0} {...f('roomsCount')} /></div>
              <div className="space-y-1"><Label>{L('Most students', 'أقصى عدد طلاب')}</Label><Input type="number" min={0} {...f('maxStudents')} /></div>
              <div className="space-y-1 md:col-span-2">
                <Label>{L('Branch manager', 'مدير الفرع')}</Label>
                <Select value={form.managerUserId || 'none'} onValueChange={(v) => setForm({ ...form, managerUserId: v === 'none' ? '' : v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">—</SelectItem>
                    {data.team.staff.map((m) => <SelectItem key={m.userId} value={m.userId}>{m.name} ({roleName(m.role, ar)})</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1 md:col-span-2"><Label>{L('Working hours', 'مواعيد العمل')}</Label><Textarea rows={2} {...f('workingHours')} placeholder={L('Sat–Thu 10:00–21:00, Fri closed', 'السبت–الخميس 10:00–21:00، الجمعة إجازة')} /></div>
              <div className="space-y-1 md:col-span-2"><Label>{L('Notes', 'ملاحظات')}</Label><Textarea rows={2} {...f('profileNotes')} /></div>
              <div className="flex justify-end gap-2 md:col-span-2">
                <Button variant="outline" onClick={() => setEditing(false)}>{L('Cancel', 'إلغاء')}</Button>
                <Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Staff (', 'الموظفين (')}{data.team.staff.length})</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {data.team.staff.length === 0 && <p className="text-slate-500">{L('No staff accounts in this branch.', 'مفيش حسابات موظفين في الفرع ده.')}</p>}
            {data.team.staff.map((m) => <p key={m.userId}>{m.name} <span className="text-xs text-slate-500">· {roleName(m.role, ar)}{m.department && m.department !== 'N/A' ? ` · ${m.department}` : ''}</span></p>)}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Instructors (', 'المدربين (')}{data.team.instructors.length})</CardTitle></CardHeader>
          <CardContent className="space-y-1 text-sm">
            {data.team.instructors.length === 0 && <p className="text-slate-500">{L('No instructors in this branch.', 'مفيش مدربين في الفرع ده.')}</p>}
            {data.team.instructors.map((t) => <p key={t.id}>{t.name} <span className="text-xs text-slate-500">· {t.designation} · {t.phone}</span></p>)}
          </CardContent>
        </Card>
      </div>
      {/* Partners part 1-B2: this place's groups, students and instructors, with quick actions */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Groups · students · instructors', 'الجروبات · الطلاب · المدربين')}</CardTitle></CardHeader>
        <CardContent><PlacePeople places={[{ id: c.id, name: c.name }]} /></CardContent>
      </Card>
      {/* a02: the programmes this branch offers (same data as Course Structure → where offered) */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Programmes offered here', 'البرامج المتاحة هنا')}</CardTitle></CardHeader>
        <CardContent><PlacePrograms campusId={c.id} /></CardContent>
      </Card>
      {/* a02 batch 3: rooms of this branch */}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Rooms', 'القاعات')}</CardTitle></CardHeader>
        <CardContent><PlaceRooms campusId={c.id} canEdit={canEdit} /></CardContent>
      </Card>
    </div>
  )
}
