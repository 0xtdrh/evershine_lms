'use client'

/**
 * a02 M4 batch 1 (2026-11-02): recorded courses: who is enrolled (access, progress, exam, certificate), enrolling a student, and the
 * catalogue (price and days per level, lessons open or in order, exam required, certificate shown at once). `?student=<id>` opens enrolling.
 */

import { useEffect, useMemo, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi, fetchPaginatedApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Card, CardContent } from '@/components/ui/card'
import { ReleasePanel } from '@/components/recorded/ReleasePanel'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { campusLabel } from '@/lib/places/label'
import { PlayCircle, Search } from 'lucide-react'
import { DripEditor, dripPayload, EMPTY_DRIP, type DripForm } from '@/components/recorded/DripEditor'
import { filterRecorded, summarizeByCourse, type RecordedFilter } from '@/lib/recorded/list-view'

interface Row {
  id: string; plan: string; price: number | null; endsAt: string | null; state: 'OPEN' | 'NOT_PAID' | 'EXPIRED'; campus: { id: string; name: string }; level: string
  student: { id: string; name: string } | null; unpaidRenewal: boolean
  progress: { done: number; total: number; pct: number; hasExam: boolean; examScore: number | null; passMark: number | null; certificate: { certificateNumber: string; isRevealed: boolean } | null } | null
}
interface Course { id: string; levelId: string; level: string; subscriptionPrice: number | null; subscriptionDays: number | null; oneTimePrice: number | null; openMode: string; examRequired: boolean; autoReveal: boolean; isActive: boolean; hasExam: boolean; unprotectedVideos: number; published?: boolean; videoDevices: number | null; openToAll?: boolean; openCampusIds?: string[] | null; openTrackIds?: string[] | null; openMinAge?: number | null; openMaxAge?: number | null; openFrom?: string | null; openUntil?: string | null; upsellLevelId?: string | null }
interface Ref { id: string; name: string }
interface OpenReport { started: number; finished: number; booked: number; conversionPct: number; rows: { studentId: string; name: string; reg: string; branch: string; startedAt: string; progress: { pct: number } | null; booked: boolean }[] }
interface LevelRow { id: string; name: string; subject: { name: string } }
interface StudentRow { id: string; firstName: string; lastName: string; registrationNumber?: string | null; campusId?: string }
interface Campus { id: string; name: string }

const sel = 'h-9 rounded-md border border-slate-200 bg-white px-2 text-sm'
const lab = 'block text-xs text-slate-500'
const date = (d: string | null) => (d ? new Date(d).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }) : '')
const stateText = (s: Row['state']) => ({ OPEN: L('Open', 'مفتوح'), NOT_PAID: L('Waiting for payment', 'مستني الدفع'), EXPIRED: L('Ended', 'خلص') })[s]
const stateColor = (s: Row['state']) => (s === 'OPEN' ? 'bg-emerald-100 text-emerald-800' : s === 'EXPIRED' ? 'bg-rose-100 text-rose-800' : 'bg-amber-100 text-amber-800')

function List({ canRenew, level, setLevel }: { canRenew: boolean; level: string; setLevel: (l: string) => void }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['recorded'], queryFn: () => fetchApi<Row[]>('/api/recorded') })
  // owner 17/11: a card per course on top (click = filter), then filters, search and order
  const [f, setF] = useState<RecordedFilter>({ sort: 'ENDS' })
  const cards = useMemo(() => summarizeByCourse(data ?? []), [data])
  const places = useMemo(() => [...new Map((data ?? []).map((r) => [r.campus.id, r.campus])).values()], [data])
  const shown = useMemo(() => filterRecorded(data ?? [], { ...f, level }), [data, f, level])
  const renew = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/recorded/${id}/renew`, { method: 'POST', body: '{}' }),
    onSuccess: () => { notify.success(L('Renewal invoice made', 'فاتورة التجديد اتعملت')); qc.invalidateQueries({ queryKey: ['recorded'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-3">
      {isLoading && <p className="text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p>}
      {data && !data.length && <p className="py-8 text-center text-sm text-slate-500">{L('Nobody is enrolled yet.', 'لسه محدش مسجل.')}</p>}
      {cards.length > 0 && (
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {cards.map((c) => (
            <button key={c.level} type="button" onClick={() => setLevel(level === c.level ? '' : c.level)}
              className={`rounded-xl border p-3 text-start transition ${level === c.level ? 'border-indigo-500 bg-indigo-50 ring-1 ring-indigo-300' : 'border-slate-200 bg-white hover:border-indigo-300'}`}>
              <p className="font-semibold text-slate-800">{c.level}</p>
              <p className="mt-1 flex flex-wrap gap-x-3 text-xs">
                <span className="text-emerald-700">{c.open} {L('open', 'شغال')}</span>
                {c.waiting > 0 && <span className="text-amber-700">{c.waiting} {L('waiting to pay', 'مستني الدفع')}</span>}
                {c.ended > 0 && <span className="text-slate-500">{c.ended} {L('ended', 'خلص')}</span>}
              </p>
              {c.avgPct != null && (
                <div className="mt-2">
                  <div className="h-1.5 rounded-full bg-slate-100"><div className="h-1.5 rounded-full bg-indigo-500" style={{ width: `${c.avgPct}%` }} /></div>
                  <p className="mt-0.5 text-[11px] text-slate-500">{L('average progress', 'متوسط التقدم')} {c.avgPct}%</p>
                </div>
              )}
            </button>
          ))}
        </div>
      )}
      {!!data?.length && (
        <div className="flex flex-wrap items-end gap-2 rounded-xl border border-slate-100 bg-slate-50/60 p-2">
          <div className="relative min-w-[12rem] flex-1">
            <Search className="pointer-events-none absolute start-2.5 top-2.5 h-4 w-4 text-slate-400" />
            <Input value={f.search ?? ''} onChange={(e) => setF({ ...f, search: e.target.value })} className="h-9 ps-8" placeholder={L('Student name…', 'اسم الطالب…')} />
          </div>
          <select className={sel} value={f.state ?? ''} onChange={(e) => setF({ ...f, state: e.target.value as RecordedFilter['state'] })}>
            <option value="">{L('Any state', 'كل الحالات')}</option>
            <option value="OPEN">{stateText('OPEN')}</option><option value="NOT_PAID">{stateText('NOT_PAID')}</option><option value="EXPIRED">{stateText('EXPIRED')}</option>
          </select>
          {places.length > 1 && (
            <select className={sel} value={f.campusId ?? ''} onChange={(e) => setF({ ...f, campusId: e.target.value })}>
              <option value="">{L('Every place', 'كل الأماكن')}</option>
              {places.map((c) => <option key={c.id} value={c.id}>{campusLabel(c)}</option>)}
            </select>
          )}
          <label className="flex h-9 items-center gap-1 text-xs text-slate-600"><input type="checkbox" checked={!!f.endingSoon} onChange={(e) => setF({ ...f, endingSoon: e.target.checked })} /> {L('Ends within a week', 'بيخلص خلال أسبوع')}</label>
          <select className={sel} value={f.sort} onChange={(e) => setF({ ...f, sort: e.target.value as RecordedFilter['sort'] })}>
            <option value="ENDS">{L('Ends first', 'الأقرب للانتهاء')}</option>
            <option value="PROGRESS_LOW">{L('Least progress', 'الأقل تقدم')}</option>
            <option value="PROGRESS_HIGH">{L('Most progress', 'الأكتر تقدم')}</option>
            <option value="NAME">{L('Name', 'الاسم')}</option>
          </select>
          <span className="ms-auto self-center text-xs text-slate-500">{shown.length} {L('of', 'من')} {data.length}</span>
        </div>
      )}
      {!!data?.length && !shown.length && <p className="py-6 text-center text-sm text-slate-500">{L('Nobody matches these filters.', 'محدش مطابق للفلاتر دي.')}</p>}
      {shown.map((r) => (
        <Card key={r.id}><CardContent className="flex flex-wrap items-center justify-between gap-3 pt-4 text-sm">
          <div className="min-w-0 space-y-1">
            <p className="font-semibold">{r.student ? <Link className="text-indigo-700 hover:underline" href={`/dashboard/students/${r.student.id}`}>{r.student.name}</Link> : '—'} · {r.level}</p>
            <p className="text-slate-600">{campusLabel(r.campus)} · {r.plan === 'ONE_TIME' ? L('One-time purchase', 'شراء مرة واحدة') : L('Subscription', 'اشتراك')}{r.endsAt ? ` · ${L('until', 'لحد')} ${date(r.endsAt)}` : ''}</p>
            {r.progress && (
              <p className="text-slate-600">
                {L(`${r.progress.done} of ${r.progress.total} done`, `${r.progress.done} من ${r.progress.total} خلصوا`)} ({r.progress.pct}%)
                {r.progress.hasExam && ` · ${L('Exam', 'الامتحان')}: ${r.progress.examScore != null ? `${Math.round(r.progress.examScore)}%` : L('not yet', 'لسه')}`}
                {r.progress.certificate && ` · ${L('Certificate', 'الشهادة')} ${r.progress.certificate.certificateNumber} ${r.progress.certificate.isRevealed ? '' : L('(hidden)', '(مخفية)')}`}
              </p>
            )}
          </div>
          <div className="flex flex-col items-end gap-2">
            <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${stateColor(r.state)}`}>{stateText(r.state)}</span>
            {canRenew && r.plan === 'SUBSCRIPTION' && !r.unpaidRenewal && <Button size="sm" variant="outline" disabled={renew.isPending} onClick={() => renew.mutate(r.id)}>{L('Renew', 'جدّد')}</Button>}
            {r.unpaidRenewal && r.state !== 'NOT_PAID' && <span className="text-xs text-amber-700">{L('Renewal invoice not paid', 'فاتورة التجديد لسه ما اتدفعتش')}</span>}
          </div>
        </CardContent></Card>
      ))}
    </div>
  )
}

function Enrol({ startStudent, onDone }: { startStudent: string | null; onDone: () => void }) {
  const { data: courses } = useQuery({ queryKey: ['recorded-courses'], queryFn: () => fetchApi<Course[]>('/api/recorded/courses') })
  const { data: campuses } = useQuery({ queryKey: ['campuses-all'], queryFn: () => fetchPaginatedApi<Campus>('/api/campuses?limit=100') })
  const [q, setQ] = useState('')
  const [student, setStudent] = useState<StudentRow | null>(null)
  const [campusId, setCampusId] = useState('')
  const [levelId, setLevelId] = useState('')
  const [plan, setPlan] = useState('')
  const { data: found } = useQuery({ queryKey: ['recorded-student-search', q], queryFn: () => fetchPaginatedApi<StudentRow>(`/api/students?search=${encodeURIComponent(q)}&limit=8`), enabled: q.trim().length >= 2 })
  const { data: first } = useQuery({ queryKey: ['recorded-start', startStudent], queryFn: () => fetchApi<StudentRow>(`/api/students/${startStudent}`), enabled: !!startStudent })
  useEffect(() => { if (first) { setStudent((s) => s ?? first); if (first.campusId) setCampusId((c) => c || first.campusId!) } }, [first])
  const course = (courses ?? []).find((c) => c.levelId === levelId)
  const go = useMutation({
    mutationFn: () => fetchApi('/api/recorded', { method: 'POST', body: JSON.stringify({ studentId: student!.id, campusId, levelId, plan }) }),
    onSuccess: () => { notify.success(L('Enrolled. The invoice is made.', 'اتسجل، والفاتورة اتعملت.')); onDone() }, onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Card><CardContent className="space-y-4 pt-4 text-sm">
      <div className="space-y-1">
        <span className={lab}>{L('Student', 'الطالب')}</span>
        {student ? (
          <span className="flex w-fit items-center gap-1 rounded-full bg-indigo-50 px-2 py-1 text-xs font-semibold text-indigo-800">{student.firstName} {student.lastName}<button type="button" aria-label={L('Remove', 'شيل')} onClick={() => setStudent(null)}>✕</button></span>
        ) : (
          <>
            <Input className="h-9 w-56" placeholder={L('Name or registration number', 'الاسم أو رقم التسجيل')} value={q} onChange={(e) => setQ(e.target.value)} />
            {q.trim().length >= 2 && <div className="flex flex-wrap gap-1">{(found?.data ?? []).map((s) => <button key={s.id} type="button" className="rounded border border-slate-200 px-2 py-1 text-xs hover:bg-slate-50" onClick={() => { setStudent(s); if (s.campusId) setCampusId(s.campusId); setQ('') }}>{s.firstName} {s.lastName}{s.registrationNumber ? ` · ${s.registrationNumber}` : ''}</button>)}</div>}
          </>
        )}
      </div>
      <div className="flex flex-wrap gap-3">
        <label className="space-y-1"><span className={lab}>{L('Place', 'المكان')}</span>
          <select className={sel} value={campusId} onChange={(e) => setCampusId(e.target.value)}><option value="">—</option>{(campuses?.data ?? []).map((c) => <option key={c.id} value={c.id}>{campusLabel(c)}</option>)}</select></label>
        <label className="space-y-1"><span className={lab}>{L('Course', 'الكورس')}</span>
          <select className={sel} value={levelId} onChange={(e) => { setLevelId(e.target.value); setPlan('') }}><option value="">—</option>{(courses ?? []).filter((c) => c.isActive).map((c) => <option key={c.levelId} value={c.levelId}>{c.level}</option>)}</select></label>
        <label className="space-y-1"><span className={lab}>{L('Plan', 'النظام')}</span>
          <select className={sel} value={plan} disabled={!course} onChange={(e) => setPlan(e.target.value)}>
            <option value="">—</option>
            {course?.subscriptionPrice != null && <option value="SUBSCRIPTION">{L(`Subscription ${course.subscriptionDays} days`, `اشتراك ${course.subscriptionDays} يوم`)} · {course.subscriptionPrice.toLocaleString('en-US')} {L('EGP', 'ج.م')}</option>}
            {course?.oneTimePrice != null && <option value="ONE_TIME">{L('One-time purchase', 'شراء مرة واحدة')} · {course.oneTimePrice.toLocaleString('en-US')} {L('EGP', 'ج.م')}</option>}
          </select></label>
      </div>
      {courses && !courses.length && <p className="text-xs text-amber-700">{L('No recorded courses yet: add one in the Courses tab.', 'لسه مفيش كورسات مسجلة: ضيف واحد من تبويب الكورسات.')}</p>}
      <Button disabled={!student || !campusId || !levelId || !plan || go.isPending} onClick={() => go.mutate()}>{L('Enrol', 'سجّل')}</Button>
    </CardContent></Card>
  )
}

function Courses({ canEdit, onOpen }: { canEdit: boolean; onOpen: (level: string) => void }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['recorded-courses'], queryFn: () => fetchApi<Course[]>('/api/recorded/courses') })
  const { data: enrolled } = useQuery({ queryKey: ['recorded'], queryFn: () => fetchApi<Row[]>('/api/recorded') })
  const countOf = (level: string) => (enrolled ?? []).filter((r) => r.level === level && r.state !== 'EXPIRED').length
  const { data: levels } = useQuery({ queryKey: ['levels-all'], queryFn: () => fetchApi<LevelRow[]>('/api/levels') })
  const empty = { levelId: '', subscriptionPrice: '', subscriptionDays: '30', oneTimePrice: '', openMode: 'ALL', examRequired: true, autoReveal: false, videoDevices: '', openToAll: false, openCampusIds: [] as string[], openTrackIds: [] as string[], openMinAge: '', openMaxAge: '', openFrom: '', openUntil: '', upsellLevelId: '', drip: EMPTY_DRIP as DripForm, giftForProspects: false, giftSeats: '', giftRewardPercent: '', giftRewardDays: '7', giftTestSlug: '' }
  const { data: campuses } = useQuery({ queryKey: ['campuses-rec'], queryFn: () => fetchApi<Ref[]>('/api/campuses') })
  const { data: tracks } = useQuery({ queryKey: ['tracks-rec'], queryFn: () => fetchApi<Ref[]>('/api/tracks') })
  const [report, setReport] = useState<string | null>(null)
  const { data: rep } = useQuery({ queryKey: ['open-report', report], queryFn: () => fetchApi<OpenReport>(`/api/recorded/open/report?levelId=${report}`), enabled: !!report })
  const toggle = (list: string[], id: string) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id])
  const [f, setF] = useState(empty)
  const [release, setRelease] = useState<string | null>(null)
  const n = (v: string) => (v === '' ? null : Number(v))
  const save = useMutation({
    mutationFn: () => fetchApi('/api/recorded/courses', { method: 'POST', body: JSON.stringify({ ...f, subscriptionPrice: n(f.subscriptionPrice), subscriptionDays: n(f.subscriptionDays), oneTimePrice: f.openToAll ? 0 : n(f.oneTimePrice), videoDevices: n(f.videoDevices), openMinAge: n(f.openMinAge), openMaxAge: n(f.openMaxAge), openFrom: f.openFrom || null, openUntil: f.openUntil || null, upsellLevelId: f.upsellLevelId || null, drip: dripPayload(f.drip), giftForProspects: f.giftForProspects, giftSeats: n(f.giftSeats), giftRewardPercent: n(f.giftRewardPercent), giftRewardDays: n(f.giftRewardDays), giftTestSlug: f.giftTestSlug || null, ...(f.openToAll && { subscriptionPrice: null }) }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setF(empty); qc.invalidateQueries({ queryKey: ['recorded-courses'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-4">
      {canEdit && (
        <Card><CardContent className="space-y-3 pt-4 text-sm">
          <div className="flex flex-wrap items-end gap-2">
            <label className="space-y-1"><span className={lab}>{L('Level (its curriculum is the course)', 'المستوى (منهجه هو الكورس)')}</span>
              <select className={sel} value={f.levelId} onChange={(e) => setF({ ...f, levelId: e.target.value })}><option value="">—</option>{(levels ?? []).map((l) => <option key={l.id} value={l.id}>{l.subject?.name} — {l.name}</option>)}</select></label>
            <label className="space-y-1"><span className={lab}>{L('Subscription price', 'سعر الاشتراك')}</span><Input type="number" min={0} className="h-9 w-28" value={f.subscriptionPrice} onChange={(e) => setF({ ...f, subscriptionPrice: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('Days', 'الأيام')}</span><Input type="number" min={1} className="h-9 w-20" value={f.subscriptionDays} onChange={(e) => setF({ ...f, subscriptionDays: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('One-time price', 'سعر الشراء مرة واحدة')}</span><Input type="number" min={0} className="h-9 w-28" value={f.oneTimePrice} onChange={(e) => setF({ ...f, oneTimePrice: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('Devices at once (empty = setting)', 'أجهزة في نفس الوقت (فاضي = الإعداد)')}</span><Input type="number" min={1} max={10} className="h-9 w-28" value={f.videoDevices} onChange={(e) => setF({ ...f, videoDevices: e.target.value })} /></label>
            <label className="space-y-1"><span className={lab}>{L('Lessons', 'الدروس')}</span>
              <select className={sel} value={f.openMode} onChange={(e) => setF({ ...f, openMode: e.target.value })}><option value="ALL">{L('All open', 'مفتوحة كلها')}</option><option value="PREVIOUS">{L('In order', 'بالترتيب')}</option></select></label>
          </div>
          <div className="flex flex-wrap gap-4 text-xs">
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.examRequired} onChange={(e) => setF({ ...f, examRequired: e.target.checked })} /> {L('The certificate needs the final exam', 'الشهادة لازم امتحان نهائي')}</label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={f.autoReveal} onChange={(e) => setF({ ...f, autoReveal: e.target.checked })} /> {L('Show the certificate at once (else it stays hidden until revealed)', 'اظهر الشهادة على طول (وإلا تفضل مخفية لحد ما تتظهر)')}</label>
          </div>
          {/* S73 (owner 29/11): lessons open little by little */}
          <DripEditor value={f.drip} onChange={(drip) => setF({ ...f, drip })} />
          {/* 9-ب (owner 24/11 + «تطوير» 29/11): a free course open to every student */}
          <div className="space-y-2 rounded-xl border border-amber-200 bg-amber-50/50 p-3">
            <label className="flex items-center gap-2 text-sm font-semibold text-amber-900"><input type="checkbox" checked={f.openToAll} onChange={(e) => setF({ ...f, openToAll: e.target.checked })} /> {L('Free and open to every student (no booking)', 'مجاني ومفتوح لكل الطلاب (من غير حجز)')}</label>
            {f.openToAll && (
              <div className="space-y-2 text-xs">
                <p className="text-slate-600">{L('It shows in «My lessons» for every student we have; the student joins with one press (no invoice). Leave the limits empty = everyone.', 'بيظهر في «دروسي» لكل طالب عندنا، والطالب بيدخله بدوسة (من غير فاتورة). سيب الحدود فاضية = الكل.')}</p>
                <div><span className={lab}>{L('Branches', 'الفروع')}</span><div className="flex flex-wrap gap-1">{(campuses ?? []).map((c) => <button key={c.id} type="button" onClick={() => setF({ ...f, openCampusIds: toggle(f.openCampusIds, c.id) })} className={`min-h-8 rounded-full border px-2 ${f.openCampusIds.includes(c.id) ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200 bg-white'}`}>{c.name}</button>)}</div></div>
                <div><span className={lab}>{L('Students of these tracks', 'طلاب التراكات دي')}</span><div className="flex flex-wrap gap-1">{(tracks ?? []).map((t) => <button key={t.id} type="button" onClick={() => setF({ ...f, openTrackIds: toggle(f.openTrackIds, t.id) })} className={`min-h-8 rounded-full border px-2 ${f.openTrackIds.includes(t.id) ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200 bg-white'}`}>{t.name}</button>)}</div></div>
                <div className="flex flex-wrap items-end gap-2">
                  <label className="space-y-1"><span className={lab}>{L('Age from', 'السن من')}</span><Input type="number" min={2} max={99} className="h-9 w-20" value={f.openMinAge} onChange={(e) => setF({ ...f, openMinAge: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('to', 'لحد')}</span><Input type="number" min={2} max={99} className="h-9 w-20" value={f.openMaxAge} onChange={(e) => setF({ ...f, openMaxAge: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('Open from', 'مفتوح من')}</span><Input type="date" className="h-9" value={f.openFrom} onChange={(e) => setF({ ...f, openFrom: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('until (empty = always)', 'لحد (فاضي = على طول)')}</span><Input type="date" className="h-9" value={f.openUntil} onChange={(e) => setF({ ...f, openUntil: e.target.value })} /></label>
                  <label className="space-y-1"><span className={lab}>{L('Suggest after it (paid course)', 'اقترح بعده (كورس مدفوع)')}</span>
                    <select className={sel} value={f.upsellLevelId} onChange={(e) => setF({ ...f, upsellLevelId: e.target.value })}><option value="">—</option>{(levels ?? []).filter((l) => l.id !== f.levelId).map((l) => <option key={l.id} value={l.id}>{l.subject?.name} — {l.name}</option>)}</select></label>
                </div>
                <div className="space-y-2 rounded-lg border border-amber-200 bg-white p-2">
                  <label className="flex items-center gap-2 text-sm font-semibold text-amber-900"><input type="checkbox" checked={f.giftForProspects} onChange={(e) => setF({ ...f, giftForProspects: e.target.checked })} /> {L('Also a gift for NEW families (accounts not booked yet + website visitors)', 'هدية كمان للعائلات الجديدة (حسابات لسه ماحجزتش + زوار الموقع)')}</label>
                  {f.giftForProspects && (
                    <div className="flex flex-wrap items-end gap-2">
                      <label className="space-y-1"><span className={lab}>{L('Seats (empty = no limit)', 'عدد الأماكن (فاضي = مفتوح)')}</span><Input type="number" min={1} className="h-9 w-24" value={f.giftSeats} onChange={(e) => setF({ ...f, giftSeats: e.target.value })} /></label>
                      <label className="space-y-1"><span className={lab}>{L('Code after finishing (% off)', 'كود بعد ما يخلّص (% خصم)')}</span><Input type="number" min={0} max={100} className="h-9 w-20" value={f.giftRewardPercent} onChange={(e) => setF({ ...f, giftRewardPercent: e.target.value })} /></label>
                      <label className="space-y-1"><span className={lab}>{L('valid days', 'صالح كام يوم')}</span><Input type="number" min={1} max={60} className="h-9 w-20" value={f.giftRewardDays} onChange={(e) => setF({ ...f, giftRewardDays: e.target.value })} /></label>
                      <label className="space-y-1"><span className={lab}>{L('Placement test at the end (its link name)', 'اختبار مستوى في الآخر (اسم لينكه)')}</span><Input className="h-9 w-40" dir="ltr" value={f.giftTestSlug} onChange={(e) => setF({ ...f, giftTestSlug: e.target.value })} /></label>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
          <Button disabled={!f.levelId || save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
        </CardContent></Card>
      )}
      {(data ?? []).map((c) => (
        <div key={c.id} className="rounded-lg border border-slate-200 p-3 text-sm">
          <p className="flex items-center justify-between gap-2 font-semibold">
            <span>{c.level}{!c.isActive ? ` · ${L('stopped', 'موقوف')}` : ''}</span>
            <button type="button" className="text-xs font-semibold text-indigo-700 hover:underline" onClick={() => onOpen(c.level)}>{countOf(c.level)} {L('enrolled', 'مشترك')} ←</button>
          </p>
          <p className="text-slate-600">
            {c.subscriptionPrice != null && `${L('Subscription', 'اشتراك')} ${c.subscriptionPrice.toLocaleString('en-US')} / ${c.subscriptionDays} ${L('days', 'يوم')}`}
            {c.subscriptionPrice != null && c.oneTimePrice != null && ' · '}
            {c.oneTimePrice != null && `${L('One-time', 'مرة واحدة')} ${c.oneTimePrice.toLocaleString('en-US')}`}
            {` · ${c.openMode === 'ALL' ? L('all open', 'مفتوحة كلها') : L('in order', 'بالترتيب')}`}
          </p>
          {/* final test S67 (11/12): a course on a level with no published curriculum has no lessons yet */}
          {c.published === false && <p className="text-xs font-semibold text-rose-700">{L('This level has no published curriculum yet: a student who joins sees no lessons. Publish it first (Learning → Curriculum).', 'منهج المستوى ده لسه مش منشور: الطالب اللي يشترك مش هيلاقي دروس. انشره الأول (التعليم ← المناهج).')}</p>}
          {c.unprotectedVideos > 0 && <p className="text-xs font-semibold text-rose-700">{L(`${c.unprotectedVideos} video(s) are not protected: a paid enrolment is refused until they are uploaded again.`, `فيه فيديوهات مش محمية (${c.unprotectedVideos}): التسجيل المدفوع مرفوض لحد ما تترفع تاني.`)}</p>}
          {/* S904–S910 (owner 12/12): lessons with a release date + move every subscriber to the newest version */}
          <button type="button" className="mt-1 text-xs font-semibold text-indigo-700 hover:underline" onClick={() => setRelease(release === c.levelId ? null : c.levelId)}>{release === c.levelId ? L('Hide lessons & updates', 'اقفل الدروس والتحديثات') : L('Lessons & updates', 'الدروس والتحديثات')}</button>
          {release === c.levelId && <ReleasePanel levelId={c.levelId} canEdit={canEdit} />}
          {c.examRequired && !c.hasExam && <p className="text-xs font-semibold text-rose-700">{L('The certificate needs a final exam and the curriculum has none yet: nobody can get it until one is added.', 'الشهادة محتاجة امتحان نهائي والمنهج لسه مفيهوش: محدش هياخدها لحد ما يتضاف.')}</p>}
          {c.openToAll && (
            <div className="mt-2 space-y-2 rounded-lg bg-amber-50 p-2 text-xs text-amber-900">
              <p className="flex flex-wrap items-center justify-between gap-2"><span>🎁 {L('Free, open to every student', 'مجاني ومفتوح لكل الطلاب')}{c.openUntil ? L(` · until ${c.openUntil.slice(0, 10)}`, ` · لحد ${c.openUntil.slice(0, 10)}`) : ''}{c.openMinAge || c.openMaxAge ? L(` · ages ${c.openMinAge ?? ''}–${c.openMaxAge ?? ''}`, ` · سن ${c.openMinAge ?? ''}–${c.openMaxAge ?? ''}`) : ''}</span>
                <button type="button" className="font-semibold underline" onClick={() => setReport(report === c.levelId ? null : c.levelId)}>{report === c.levelId ? L('Hide report', 'اقفل التقرير') : L('Report', 'التقرير')}</button></p>
              {report === c.levelId && rep && (
                <div className="space-y-1">
                  <p className="font-semibold">{L(`Started ${rep.started} · finished ${rep.finished} · booked the paid course ${rep.booked} (${rep.conversionPct}%)`, `بدأ ${rep.started} · خلّص ${rep.finished} · حجز الكورس المدفوع ${rep.booked} (${rep.conversionPct}%)`)}</p>
                  {rep.rows.slice(0, 50).map((r) => <p key={r.studentId} className="text-slate-700">{r.name} <span className="text-slate-500">{r.reg} · {r.branch}</span> · {r.progress?.pct ?? 0}%{r.booked ? L(' · booked', ' · حجز') : ''}</p>)}
                </div>
              )}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export default function RecordedPage() {
  useI18n()
  const { can, allPlaces } = useMyPermissions()
  const qc = useQueryClient()
  const [urlTab, setUrlTab] = useUrlTab()
  const [startStudent, setStartStudent] = useState<string | null>(null)
  useEffect(() => { setStartStudent(new URLSearchParams(window.location.search).get('student')) }, [])
  const tab = urlTab ?? (startStudent ? 'enrol' : 'list')
  const [level, setLevel] = useState('')
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold"><PlayCircle className="h-5 w-5 text-indigo-600" /> {L('Recorded courses', 'الكورسات المسجلة')}</h1>
        <p className="text-sm text-slate-500">{L('A student takes a course alone: lessons at any time, with a subscription or a one-time purchase.', 'الطالب بياخد الكورس لوحده: الدروس في أي وقت، باشتراك أو شراء مرة واحدة.')}</p>
      </div>
      <Tabs value={tab} onValueChange={setUrlTab}>
        <TabsList>
          <TabsTrigger value="list">{L('Students', 'الطلاب')}</TabsTrigger>
          {can('recorded_courses', 'create') && <TabsTrigger value="enrol">{L('Enrol', 'تسجيل')}</TabsTrigger>}
          <TabsTrigger value="courses">{L('Courses', 'الكورسات')}</TabsTrigger>
        </TabsList>
        <TabsContent value="list" className="mt-4"><List canRenew={can('recorded_courses', 'update')} level={level} setLevel={setLevel} /></TabsContent>
        {can('recorded_courses', 'create') && <TabsContent value="enrol" className="mt-4"><Enrol startStudent={startStudent} onDone={() => { qc.invalidateQueries({ queryKey: ['recorded'] }); setUrlTab('list') }} /></TabsContent>}
        <TabsContent value="courses" className="mt-4">{/* S913 (owner 13/12): the catalogue is company-wide — the server refuses anyone without every place */}
          <Courses canEdit={allPlaces && can('recorded_courses', 'update')} onOpen={(l) => { setLevel(l); setUrlTab('list') }} /></TabsContent>
      </Tabs>
    </div>
  )
}
