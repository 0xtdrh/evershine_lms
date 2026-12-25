'use client'

import { tellMovedExtras, type DayOffAnswer } from '@/components/schedule/day-off-told'
import { useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { CalendarOff, Loader2, Trash2 } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { DateInput } from '@/components/ui/date-input'
import { campusLabel } from '@/lib/places/label'
import { cairoToday } from '@/lib/dates/cairo'

interface Holiday { id: string; date: string; name: string; campus: { id: string; name: string } | null; appliesTo?: string[] | null }
interface Campus { id: string; name: string }

/** Branch / company days off: sessions on those days move to the next scheduled slot (phase A). */
export default function HolidaysPage() {
  const { locale } = useI18n() // re-render on a language switch
  const qc = useQueryClient()
  const { data: session } = useSession()
  const isSuper = session?.user?.role === 'SUPER_ADMIN'
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  const canCreate = !!perms?.permissions?.holidays?.includes('create')
  const canDelete = !!perms?.permissions?.holidays?.includes('delete')
  const today = cairoToday()
  const { data: rows, isLoading } = useQuery({ queryKey: ['holidays'], queryFn: () => fetchApi<Holiday[]>(`/api/holidays?from=${today}`) })
  const { data: campuses = [] } = useQuery({ queryKey: ['campuses'], queryFn: () => fetchApi<Campus[]>('/api/campuses') })
  const [form, setForm] = useState({ date: '', toDate: '', name: '', campusId: isSuper ? 'ALL' : '' })
  const [ways, setWays] = useState<string[]>([])
  const add = useMutation({
    mutationFn: () => fetchApi<DayOffAnswer>('/api/holidays', {
      method: 'POST',
      body: JSON.stringify({ appliesTo: ways.length ? ways : null, date: form.date, toDate: form.toDate || null, name: form.name, campusId: form.campusId === 'ALL' ? null : form.campusId || session?.user?.campusId || null }),
    }),
    onSuccess: (r) => { notify.success(r.added ? L(`${r.added} day(s) added`, `اتضاف ${r.added} يوم`) : L('Already a holiday', 'اليوم ده إجازة بالفعل')); tellMovedExtras(r); setForm({ ...form, date: '', toDate: '', name: '' }); qc.invalidateQueries({ queryKey: ['holidays'] }); qc.invalidateQueries({ queryKey: ['groups-schedule'] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not add it', 'ماتضافش')),
  })
  const remove = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/holidays/${id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Removed', 'اتشالت')); qc.invalidateQueries({ queryKey: ['holidays'] }); qc.invalidateQueries({ queryKey: ['groups-schedule'] }) },
    onError: (e: Error) => notify.error(e.message || L('Could not remove it', 'ماتشالش')),
  })
  return (
    <div className="space-y-4">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><CalendarOff className="h-5 w-5 text-indigo-600" /> {L('Holidays', 'الإجازات')}</h1>
        <p className="text-sm text-slate-500">{L("A session that falls on a holiday moves to the group's next scheduled day — no session is lost. To keep the month on time, add an extra session from the group page.", 'الحصة اللي تيجي في إجازة بتتنقل لميعاد الجروب اللي بعده — مفيش حصة بتضيع. علشان الشهر يخلص في ميعاده، ضيف حصة زيادة من صفحة الجروب.')}</p>
      </div>
      {canCreate && (
        <Card>
          <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Add a holiday', 'ضيف إجازة')}</CardTitle><CardDescription>{L('One day, or a range (up to 60 days).', 'يوم واحد أو فترة (لحد 60 يوم).')}</CardDescription></CardHeader>
          <CardContent className="flex flex-wrap items-end gap-2 text-sm">
            <div className="space-y-1"><Label className="text-xs">{L('From', 'من')}</Label><DateInput className="h-9 w-40" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} /></div>
            <div className="space-y-1"><Label className="text-xs">{L('To (optional)', 'لحد (اختياري)')}</Label><DateInput className="h-9 w-40" value={form.toDate} onChange={(e) => setForm({ ...form, toDate: e.target.value })} /></div>
            <div className="min-w-[180px] flex-1 space-y-1"><Label className="text-xs">{L('Name', 'الاسم')}</Label><Input className="h-9" placeholder={L('e.g. Eid al-Adha', 'مثلاً: عيد الأضحى')} value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} /></div>
            {isSuper && (
              <div className="space-y-1">
                <Label className="text-xs">{L('For', 'لمين')}</Label>
                <Select value={form.campusId || 'ALL'} onValueChange={(v) => setForm({ ...form, campusId: v })}>
                  <SelectTrigger className="h-9 w-48"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="ALL">{L('The whole company', 'الشركة كلها')}</SelectItem>
                    {campuses.map((c) => <SelectItem key={c.id} value={c.id}>{campusLabel(c)}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            )}
            <div className="w-full space-y-1">
              <Label className="text-xs">{L('Who is off? (none ticked = as usual: a branch holiday stops branch sessions, a company one stops everything)', 'مين إجازة؟ (من غير اختيار = زي العادي: إجازة الفرع توقف حصص الفرع، وإجازة الشركة توقف كله)')}</Label>
              <div className="flex flex-wrap gap-3 text-xs">
                {[['BRANCH', L('Branch sessions', 'حصص الفرع')], ['ONLINE', L('Online sessions', 'حصص الأونلاين')], ['ONE_TO_ONE', 'One-to-One']].map(([k, t]) => (
                  <label key={k} className="flex items-center gap-1"><input type="checkbox" checked={ways.includes(k)} onChange={() => setWays(ways.includes(k) ? ways.filter((x) => x !== k) : [...ways, k])} /> {t}</label>
                ))}
              </div>
            </div>
            <Button className="h-9" disabled={!form.date || form.name.trim().length < 2 || add.isPending} onClick={() => add.mutate()}>{L('Add', 'ضيف')}</Button>
          </CardContent>
        </Card>
      )}
      <Card>
        <CardHeader className="pb-2"><CardTitle className="text-sm">{L('Coming holidays', 'الإجازات الجاية')}</CardTitle></CardHeader>
        <CardContent className="space-y-1.5 text-sm">
          {isLoading && <p className="flex items-center gap-2 text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
          {(rows ?? []).length === 0 && !isLoading && <p className="text-slate-500">{L('No holidays coming.', 'مفيش إجازات جاية.')}</p>}
          {(rows ?? []).map((h) => (
            <div key={h.id} className="flex items-center justify-between rounded-lg border border-slate-200 px-3 py-1.5">
              <span>
                <strong>{new Date(`${h.date}T00:00:00Z`).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}</strong>
                {' · '}{h.name}
                <span className="ms-2 text-xs text-slate-500">{h.campus ? h.campus.name : L('Whole company', 'الشركة كلها')}{Array.isArray(h.appliesTo) && h.appliesTo.length ? ` · ${L('off', 'إجازة')}: ${h.appliesTo.map((w) => ({ BRANCH: L('branch sessions', 'حصص الفرع'), ONLINE: L('online sessions', 'حصص الأونلاين'), ONE_TO_ONE: 'One-to-One' } as Record<string, string>)[w] ?? w).join('، ')}` : ''}</span>
              </span>
              {canDelete && <button disabled={remove.isPending} type="button" className="text-rose-500 hover:text-rose-700" onClick={async () => { if (await ask(L('Remove this holiday? Its sessions come back on their normal days.', 'تشيل الإجازة دي؟ حصصها هترجع في مواعيدها العادية.'))) remove.mutate(h.id) }} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>}
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}
