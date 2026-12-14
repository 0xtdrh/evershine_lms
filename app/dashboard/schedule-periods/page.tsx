'use client'

/**
 * 1-ج temporary times for a period (Ramadan) — owner 7/12, docs/design-ramadan-schedule.md.
 * List of periods → open one (?id=) → each group's period times, «move them all», clashes, «tell the families».
 * After the period every group goes back to its normal times by itself (the session maths reads the periods).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Suspense, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask } from '@/components/ui/confirm-dialog'
import { PeriodGroups, type Clash, type PeriodGroup } from '@/components/periods/PeriodGroups'
import { campusLabel } from '@/lib/places/label'
import { L, useI18n } from '@/lib/i18n/client'
import type { Slot } from '@/lib/groups/schedule-calendar'
import { ArrowRight, Bell, CalendarClock, Loader2, Pencil, Plus, XCircle } from 'lucide-react'

interface Period { id: string; name: string; fromDate: string; toDate: string; campusId: string | null; campusName: string | null; noticeDays: number; noticeSentAt: string | null; groups: number; decided: number }
interface Detail { period: Period; groups: PeriodGroup[]; clashes: Clash[]; missing: number }
interface Campus { id: string; name: string }

const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', day: 'numeric', month: 'long' })

export default function SchedulePeriodsPageWrap() {
  return <Suspense><SchedulePeriodsPage /></Suspense>
}

function SchedulePeriodsPage() {
  useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  // ?id=<period> opens one period (a link from «your work today» or a shared link)
  const router = useRouter()
  const path = usePathname()
  const id = useSearchParams().get('id') ?? ''
  const setId = (v: string) => router.replace(v ? `${path}?id=${v}` : path, { scroll: false })
  const [adding, setAdding] = useState(false)
  const { data: periods, isLoading } = useQuery({ queryKey: ['schedule-periods'], queryFn: () => fetchApi<Period[]>('/api/schedule-periods') })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['schedule-periods'] }); qc.invalidateQueries({ queryKey: ['groups-schedule'] }) }

  return (
    <PageFrame phoneBar={can('schedule_periods', 'create') && !id}>
      <PageHeader
        icon={CalendarClock}
        title={L('Temporary times', 'المواعيد المؤقتة')}
        help={L('Other times for the groups during a period. After it every group goes back to its normal times by itself, and families are told before and after.', 'مواعيد تانية للجروبات في فترة. بعدها كل جروب بيرجع لمواعيده العادية لوحده، والأهالي بيتبلّغوا قبلها وبعدها.')}
        primary={!id ? { label: L('New period', 'فترة جديدة'), icon: Plus, onClick: () => setAdding(true), hidden: !can('schedule_periods', 'create') } : undefined}
      />
      {id ? <PeriodView id={id} onBack={() => setId('')} onChanged={refresh} /> : (
        <section className="space-y-2">
          {isLoading && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>}
          {!isLoading && !(periods ?? []).length && (
            <ListEmpty icon={CalendarClock} title={L('No temporary period yet', 'مفيش فترة مؤقتة لسه')} hint={L('For any period with other times (Ramadan, summer, exams…) — make it a few weeks before.', 'لأي فترة ليها مواعيد تانية (رمضان، الصيف، الامتحانات…) — اعملها قبلها بكام أسبوع.')} action={can('schedule_periods', 'create') ? { label: L('New period', 'فترة جديدة'), onClick: () => setAdding(true) } : null} />
          )}
          {(periods ?? []).map((p) => (
            <button key={p.id} type="button" onClick={() => setId(p.id)} className="flex w-full items-center justify-between gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-start hover:border-indigo-300">
              <span className="min-w-0">
                <b className="block text-slate-900">{p.name}</b>
                <span className="text-xs text-slate-500">{day(p.fromDate)} – {day(p.toDate)} · {p.campusName ?? L('Whole company', 'الشركة كلها')}</span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-1 text-xs">
                <StatusPill tone={p.decided >= p.groups ? 'good' : 'wait'}>{L(`${p.decided} of ${p.groups} groups set`, `${p.decided} من ${arCount(p.groups, AR_NOUN.group)}`)}</StatusPill>
                {p.noticeSentAt && <span className="text-emerald-700">✓ {L('Families told', 'الأهالي اتبلّغوا')}</span>}
              </span>
            </button>
          ))}
        </section>
      )}
      {adding && <NewPeriod onClose={() => setAdding(false)} onMade={(newId) => { setAdding(false); refresh(); setId(newId) }} />}
    </PageFrame>
  )
}

/** Change the name, dates or notice days of a period (the place stays). New dates = the families are told again. */
function EditPeriod({ period, onClose, onSaved }: { period: Period; onClose: () => void; onSaved: () => void }) {
  const [f, setF] = useState({ name: period.name, fromDate: period.fromDate, toDate: period.toDate, noticeDays: String(period.noticeDays) })
  const moved = f.fromDate !== period.fromDate || f.toDate !== period.toDate
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/schedule-periods/${period.id}`, { method: 'PATCH', body: JSON.stringify({ name: f.name, fromDate: f.fromDate, toDate: f.toDate, noticeDays: Number(f.noticeDays) || period.noticeDays }) }),
    onSuccess: () => { notify.success(L('Period saved', 'الفترة اتحفظت')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{L('Edit the period', 'عدّل الفترة')}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="block space-y-1">{L('Name', 'الاسم')}<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">{L('From', 'من')}<DateInput value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value })} /></label>
            <label className="space-y-1">{L('To', 'لحد')}<DateInput value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} /></label>
          </div>
          <label className="block space-y-1">{L('Tell the families … days before (and again the day before)', 'بلّغ الأهالي قبلها بـ … أيام (ومرة تانية قبلها بيوم)')}<Input type="number" inputMode="numeric" min={1} max={30} value={f.noticeDays} onChange={(e) => setF({ ...f, noticeDays: e.target.value })} /></label>
          <p className="text-xs text-slate-500">{L('A period is 3 months at most. The group times you set stay as they are.', 'الفترة 3 شهور بالكتير. مواعيد الجروبات اللي حددتها بتفضل زي ما هي.')}</p>
          {moved && <p className="rounded-xl border border-amber-300 bg-amber-50 p-2.5 text-xs text-amber-900">ℹ️ {L('New dates: the families will be told again with the new dates (before it and the day before).', 'تواريخ جديدة: الأهالي هيتبلّغوا تاني بالتواريخ الجديدة (قبلها وقبلها بيوم).')}</p>}
          <Button className="w-full" disabled={save.isPending || f.name.trim().length < 2 || !f.fromDate || !f.toDate || f.toDate < f.fromDate} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function NewPeriod({ onClose, onMade }: { onClose: () => void; onMade: (id: string) => void }) {
  const { role } = useMyPermissions()
  const { data: campuses = [] } = useQuery({ queryKey: ['campuses'], queryFn: () => fetchApi<Campus[]>('/api/campuses') })
  const [f, setF] = useState({ name: '', fromDate: '', toDate: '', campusId: role === 'SUPER_ADMIN' || role === 'ADMIN' ? '' : (campuses[0]?.id ?? ''), noticeDays: '5' })
  const make = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/schedule-periods', { method: 'POST', body: JSON.stringify({ ...f, campusId: f.campusId || null, noticeDays: Number(f.noticeDays) || 5 }) }),
    onSuccess: (p) => { notify.success(L('Period made — now set the group times', 'الفترة اتعملت — حدّد مواعيد الجروبات')); onMade(p.id) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader><DialogTitle>{L('New period', 'فترة جديدة')}</DialogTitle></DialogHeader>
        <div className="space-y-3 text-sm">
          <label className="block space-y-1">{L('Name', 'الاسم')}<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder={L('e.g. Ramadan 2027 · Summer · Exams', 'مثلاً: رمضان 2027 · الصيف · الامتحانات')} /></label>
          <div className="grid grid-cols-2 gap-2">
            <label className="space-y-1">{L('From', 'من')}<DateInput value={f.fromDate} onChange={(e) => setF({ ...f, fromDate: e.target.value })} /></label>
            <label className="space-y-1">{L('To', 'لحد')}<DateInput value={f.toDate} onChange={(e) => setF({ ...f, toDate: e.target.value })} /></label>
          </div>
          <label className="block space-y-1">{L('For', 'لمين')}
            <select className="h-10 w-full rounded-lg border border-slate-200 bg-white px-2" value={f.campusId} onChange={(e) => setF({ ...f, campusId: e.target.value })}>
              <option value="">{L('The whole company (branch + online)', 'الشركة كلها (الفرع والأونلاين)')}</option>
              {campuses.map((c) => <option key={c.id} value={c.id}>{campusLabel(c)}</option>)}
            </select>
          </label>
          <label className="block space-y-1">{L('Tell the families … days before (and again the day before)', 'بلّغ الأهالي قبلها بـ … أيام (ومرة تانية قبلها بيوم)')}<Input type="number" inputMode="numeric" min={1} max={30} value={f.noticeDays} onChange={(e) => setF({ ...f, noticeDays: e.target.value })} /></label>
          <Button className="w-full" disabled={make.isPending || f.name.trim().length < 2 || !f.fromDate || !f.toDate} onClick={() => make.mutate()}>{L('Make the period', 'اعمل الفترة')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

function PeriodView({ id, onBack, onChanged }: { id: string; onBack: () => void; onChanged: () => void }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const key = ['schedule-period', id]
  const [editing, setEditing] = useState(false)
  const { data, isLoading, isError } = useQuery({ queryKey: key, queryFn: () => fetchApi<Detail>(`/api/schedule-periods/${id}`), retry: false })
  const after = (d?: Detail) => { if (d) qc.setQueryData(key, d); else qc.invalidateQueries({ queryKey: key }); onChanged() }
  const save = useMutation({
    mutationFn: (rows: { classSectionId: string; off: boolean; slots: Slot[] }[]) => fetchApi<Detail>(`/api/schedule-periods/${id}/times`, { method: 'PUT', body: JSON.stringify({ rows }) }),
    onSuccess: (d) => { notify.success(d.clashes.length ? L('Saved — check the clashes in red', 'اتحفظ — راجع التعارضات اللي بالأحمر') : L('Saved', 'اتحفظ')); after(d) },
    onError: (e: Error) => notify.error(e.message),
  })
  const clear = useMutation({
    mutationFn: (group: string) => fetchApi(`/api/schedule-periods/${id}/times?group=${group}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Back to its normal times in this period', 'رجع لمواعيده العادية في الفترة دي')); after() },
  })
  const tell = useMutation({
    mutationFn: () => fetchApi<{ groups: number; sent: number }>(`/api/schedule-periods/${id}/notify`, { method: 'POST' }),
    onSuccess: (r) => { notify.success(L(`Families of ${r.groups} group(s) told`, `أهالي ${arCount(r.groups, AR_NOUN.group)} اتبلّغوا`)); after() },
    onError: (e: Error) => notify.error(e.message),
  })
  const cancel = useMutation({
    mutationFn: () => fetchApi(`/api/schedule-periods/${id}`, { method: 'DELETE' }),
    onSuccess: () => { notify.success(L('Period cancelled — the normal times stay', 'الفترة اتلغت — المواعيد العادية مكمّلة')); onChanged(); onBack() },
  })
  // a cancelled / removed period (or an old link) → say so instead of loading forever
  if (isError) return <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-700"><p>{L('This period was cancelled or no longer exists.', 'الفترة دي اتلغت أو مش موجودة.')}</p><Button size="sm" variant="outline" onClick={onBack}>{L('Back to the periods', 'ارجع للفترات')}</Button></div>
  if (isLoading || !data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const p = data.period
  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm text-indigo-700"><ArrowRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /> {L('All periods', 'كل الفترات')}</button>
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h2 className="text-lg font-bold text-slate-900">{p.name}</h2>
            <p className="text-sm text-slate-600">{day(p.fromDate)} – {day(p.toDate)}</p>
          </div>
          <StatusPill tone={data.missing ? 'wait' : 'good'}>{data.missing ? L(`${data.missing} group(s) without times`, `${arCount(data.missing, AR_NOUN.group)} من غير مواعيد`) : L('Every group set', 'كل الجروبات اتحددت')}</StatusPill>
        </div>
        <p className="text-xs text-slate-500">{L(`A group without period times keeps its normal times. Families are told ${p.noticeDays} days before and the day before; after the period they get «back to the normal times».`, `الجروب اللي ملوش مواعيد في الفترة بيفضل على مواعيده العادية. الأهالي بيتبلّغوا قبلها بـ ${p.noticeDays} أيام وقبلها بيوم، وبعد الفترة بيوصلهم «رجعنا للمواعيد العادية».`)}</p>
        {can('schedule_periods', 'update') && (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" variant="outline" className="gap-1" onClick={() => setEditing(true)}><Pencil className="h-4 w-4" /> {L('Edit the period', 'عدّل الفترة')}</Button>
            <Button size="sm" className="gap-1" disabled={tell.isPending} onClick={() => tell.mutate()}><Bell className="h-4 w-4" /> {p.noticeSentAt ? L('Tell the families again', 'بلّغ الأهالي تاني') : L('Tell the families now', 'بلّغ الأهالي دلوقتي')}</Button>
            {can('schedule_periods', 'delete') && <Button size="sm" variant="ghost" className="gap-1 text-rose-600" disabled={cancel.isPending} onClick={async () => { if (await ask(L('Cancel this period? Every group keeps its normal times.', 'تلغي الفترة دي؟ كل الجروبات هتفضل على مواعيدها العادية.'), { danger: true })) cancel.mutate() }}><XCircle className="h-4 w-4" /> {L('Cancel the period', 'الغي الفترة')}</Button>}
          </div>
        )}
      </section>
      {editing && <EditPeriod period={p} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); after() }} />}
      {data.groups.length === 0
        ? <ListEmpty icon={CalendarClock} title={L('No running groups in this place', 'مفيش جروبات شغّالة في المكان ده')} />
        : <PeriodGroups groups={data.groups} clashes={data.clashes} canEdit={can('schedule_periods', 'update')} saving={save.isPending} onSave={(rows) => save.mutateAsync(rows)} onClear={(g) => clear.mutate(g)} />}
    </div>
  )
}
