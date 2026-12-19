'use client'

/**
 * S1287 smart trial lessons (owner 18/12): the desk books a trial → the instructor answers 3 questions after it → the system
 * suggests the level + a group with a seat → the desk sends the family the report link on WhatsApp → the family books with one
 * press. Instructors (TEACHER) see only the trials given to them. RBAC trial_lessons. Engine lib/trials/engine.ts.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, MessageCircle, Plus, Sparkles } from 'lucide-react'
import { ApiError, fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { StatusPill } from '@/components/ui/status-pill'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask } from '@/components/ui/confirm-dialog'
import { cairoToday } from '@/lib/dates/cairo'

type Row = {
  id: string; childName: string; childDob: string | null; parentName: string | null; phone: string; date: string; time: string | null; status: string
  fit: string | null; enjoy: number | null; strength: string | null; staffNote: string | null; sent: boolean; openedAt: string | null
  level: string; suggestedLevel: string | null; group: string | null; suggestedGroup: string | null; campus: string; teacher: string | null; teacherUserId: string | null; campusId: string; toFill: boolean; noTeacher: boolean
}
type Data = { today: string; staff: boolean; rows: Row[] }
type Opt = { id: string; name: string }
type Options = { campuses: Opt[]; levels: Opt[]; teachers: Opt[]; groups: Opt[] }

const ST: Record<string, [string, string, 'good' | 'wait' | 'bad' | 'off' | 'new']> = {
  BOOKED: ['Booked', 'متحجزة', 'new'], DONE: ['Report written', 'التقرير اتكتب', 'good'], NO_SHOW: ['Did not come', 'ماجاش', 'bad'], CANCELLED: ['Cancelled', 'اتلغت', 'off'],
}
const FIT: Record<string, [string, string]> = { STRONG: ['Ahead of this level', 'سابق المستوى ده'], RIGHT: ['The level fits', 'المستوى مناسب'], EASIER: ['Start one level lower', 'يبدأ من مستوى أبسط'] }
const ENJOY: [string, string, string][] = [['😐', 'Needs time', 'محتاج وقت'], ['🙂', 'Engaged', 'اندمج'], ['🤩', 'Loved it', 'مبسوط جدًا']]
const FILTERS: [string, string, string][] = [['ALL', 'All', 'الكل'], ['BOOKED', 'Booked', 'متحجزة'], ['NO_TEACHER', 'No instructor', 'من غير مدرب'], ['TO_SEND', 'To send', 'مستنية تتبعت'], ['DONE', 'Report written', 'اتكتب التقرير'], ['NO_SHOW', 'Did not come', 'ماجاش']]
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const day = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Africa/Cairo' })

export default function TrialsPage() {
  useI18n()
  const qc = useQueryClient()
  // read after mount (no useSearchParams → no Suspense needed); today tasks link here with ?status=
  const [status, setStatus] = useState('ALL')
  useEffect(() => { try { const s = new URLSearchParams(window.location.search).get('status'); if (s) setStatus(s) } catch { /* ignore */ } }, [])
  const pick = (k: string) => { setStatus(k); window.history.replaceState(null, '', k === 'ALL' ? '/dashboard/trials' : `/dashboard/trials?status=${k}`) }
  const { can, ready } = useMyPermissions()
  const [adding, setAdding] = useState(false)
  // opened from an event guest's row («Book the trial»): the form opens filled
  useEffect(() => { if (sessionStorage.getItem(PREFILL)) setAdding(true) }, [])
  const [filling, setFilling] = useState<Row | null>(null)
  const [sending, setSending] = useState<{ row: Row; url: string; text: string; whatsapp: string | null; groupChanged: boolean; hasGroup: boolean } | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['trials', status], queryFn: () => fetchApi<Data>(`/api/trials?status=${status}`), enabled: ready && can('trial_lessons', 'read') })
  const refresh = () => qc.invalidateQueries({ queryKey: ['trials'] })
  const setSt = useMutation({
    mutationFn: (v: { id: string; status: string }) => fetchApi(`/api/trials/${v.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'status', status: v.status }) }),
    onSuccess: () => { refresh(); notify.success(L('Saved', 'اتحفظ')) }, onError: (e: Error) => notify.error(e.message),
  })
  const setTeacher = useMutation({
    mutationFn: (v: { id: string; teacherUserId: string }) => fetchApi(`/api/trials/${v.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'teacher', teacherUserId: v.teacherUserId }) }),
    onSuccess: () => { refresh(); qc.invalidateQueries({ queryKey: ['today'] }); notify.success(L('Saved — the instructor was told', 'اتحفظ — والمدرب جاله تنبيه')) }, onError: (e: Error) => notify.error(e.message),
  })
  const send = useMutation({
    mutationFn: (row: Row) => fetchApi<{ url: string; text: string; whatsapp: string | null; groupChanged: boolean; hasGroup: boolean }>(`/api/trials/${row.id}/send`, { method: 'POST' }).then((r) => ({ row, ...r })),
    onSuccess: (r) => { refresh(); setSending(r) }, onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('trial_lessons', 'read')) return <AccessDenied title={L('Trial lessons', 'الحصص التجريبية')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  const rows = data?.rows ?? []
  const counts = { booked: rows.filter((r) => r.status === 'BOOKED').length, toFill: rows.filter((r) => r.toFill).length, toSend: rows.filter((r) => r.status === 'DONE' && !r.sent).length, opened: rows.filter((r) => r.openedAt).length }
  return (
    <PageFrame width="max-w-4xl" phoneBar={can('trial_lessons', 'create')}>
      <PageHeader icon={Sparkles} title={L('Trial lessons', 'الحصص التجريبية')}
        help={L('Book a trial → the instructor answers 3 questions → the family gets a report with the right level and a group to book.', 'احجز حصة تجريبية ← المدرب يجاوب 3 أسئلة ← الأهل ياخدوا تقرير فيه المستوى المناسب وجروب يحجزوا فيه بضغطة.')}
        primary={{ label: L('Book a trial', 'احجز حصة تجريبية'), icon: Plus, onClick: () => setAdding(true), hidden: !can('trial_lessons', 'create') }} />
      <div className="grid grid-cols-2 gap-2 text-center sm:grid-cols-4">
        {[[L('Booked', 'متحجزة'), counts.booked], [L('Waiting for the instructor', 'مستنية المدرب'), counts.toFill], [L('Ready to send', 'جاهزة تتبعت'), counts.toSend], [L('Families opened it', 'الأهل فتحوها'), counts.opened]].map(([k, v], i) => (
          <div key={i} className="rounded-2xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-500">{k}</p><p className="text-lg font-bold text-slate-900">{v}</p></div>
        ))}
      </div>
      <div className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {FILTERS.map(([k, en, ar]) => <button key={k} type="button" onClick={() => pick(k)} className={`min-h-10 shrink-0 flex-1 whitespace-nowrap rounded-lg px-3 ${status === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{L(en, ar)}</button>)}
      </div>
      {isLoading || !data ? <PageSkeleton variant="list" rows={4} title={false} /> : !rows.length ? (
        <p className="py-10 text-center text-sm text-slate-400">{L('No trial lessons here yet.', 'مفيش حصص تجريبية هنا لسه.')}</p>
      ) : (
        <div className="tn-stagger grid gap-2">
          {rows.map((r) => (
            <div key={r.id} className={`space-y-2 rounded-2xl border bg-white p-3 shadow-sm ${r.toFill || r.noTeacher || (r.status === 'DONE' && !r.sent) ? 'border-amber-300' : 'border-slate-200'}`}>
              <div className="flex flex-wrap items-center gap-2">
                <b className="text-slate-900">{r.childName}</b>
                <span className="text-xs text-slate-500">{day(r.date)}{r.time ? ` · ${r.time}` : ''} · {r.campus}</span>
                <span className="ms-auto"><StatusPill tone={ST[r.status]?.[2] ?? 'neutral'}>{L(ST[r.status]?.[0] ?? r.status, ST[r.status]?.[1] ?? r.status)}</StatusPill></span>
              </div>
              <p className="text-sm text-slate-600">{L('Tries', 'بيجرّب')}: {r.level}{r.group ? ` · ${r.group}` : ''}{r.teacher ? ` · ${L('Instructor', 'المدرب')}: ${r.teacher}` : ''}{data.staff && r.parentName ? ` · ${r.parentName}` : ''}</p>
              {data.staff && r.status === 'BOOKED' && !r.teacherUserId && <ChooseTeacher campusId={r.campusId} busy={setTeacher.isPending} onPick={(teacherUserId) => setTeacher.mutate({ id: r.id, teacherUserId })} />}
              {r.status === 'DONE' && (
                <div className="space-y-1 rounded-xl bg-slate-50 p-2 text-sm">
                  <p>{ENJOY[(r.enjoy ?? 2) - 1]?.[0]} {L(FIT[r.fit ?? 'RIGHT'][0], FIT[r.fit ?? 'RIGHT'][1])} — {r.strength}</p>
                  <p className="font-semibold text-indigo-700">{L('Suggested', 'المقترح')}: {r.suggestedLevel ?? r.level} · {r.suggestedGroup ?? L('no group with a seat now — add to the waiting list', 'مفيش جروب فيه مكان دلوقتي — حطّه في قايمة الانتظار')}</p>
                  {r.staffNote && <p className="text-xs text-slate-500">{L('Team note (not shown to the family)', 'ملاحظة للفريق (مش بتظهر للأهل)')}: {r.staffNote}</p>}
                  {r.sent && <p className="text-xs text-slate-500">{r.openedAt ? L('✓ The family opened the report', '✓ الأهل فتحوا التقرير') : L('Sent — not opened yet', 'اتبعت — لسه ماتفتحش')}</p>}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                {r.status === 'BOOKED' && r.date <= (data.today ?? cairoToday()) && (data.staff || r.teacherUserId) && (
                  <button type="button" onClick={() => setFilling(r)} className="min-h-11 flex-1 rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white">{L('Answer the 3 questions', 'جاوب الـ 3 أسئلة')}</button>
                )}
                {r.status === 'DONE' && data.staff && (
                  <button type="button" disabled={send.isPending} onClick={() => send.mutate(r)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white disabled:opacity-60"><MessageCircle className="h-4 w-4" />{r.sent ? L('Send the report again', 'ابعت التقرير تاني') : L('Send the report to the family', 'ابعت التقرير للأهل')}</button>
                )}
                {r.status === 'BOOKED' && data.staff && (
                  <>
                    <button type="button" disabled={setSt.isPending} onClick={() => setSt.mutate({ id: r.id, status: 'NO_SHOW' })} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700">{L('Did not come', 'ماجاش')}</button>
                    <button type="button" disabled={setSt.isPending} onClick={async () => { if (await ask(L('Cancel this trial lesson?', 'تلغي الحصة التجريبية دي؟'), { yes: L('Cancel it', 'الغيها') })) setSt.mutate({ id: r.id, status: 'CANCELLED' }) }} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700">{L('Cancel', 'الغي')}</button>
                  </>
                )}
                {(r.status === 'NO_SHOW' || r.status === 'CANCELLED') && data.staff && (
                  <button type="button" disabled={setSt.isPending} onClick={() => setSt.mutate({ id: r.id, status: 'BOOKED' })} className="min-h-11 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700">{L('Book it again', 'رجّعها متحجزة')}</button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {adding && <AddTrial onClose={() => setAdding(false)} onDone={() => { setAdding(false); refresh() }} />}
      {filling && <FillTrial row={filling} onClose={() => setFilling(null)} onDone={() => { setFilling(null); refresh() }} />}
      {sending && (
        <Dialog open onOpenChange={(o) => !o && setSending(null)}>
          <DialogContent>
            <DialogHeader><DialogTitle>{L('Send the report', 'ابعت التقرير')} — {sending.row.childName}</DialogTitle></DialogHeader>
            <p className="whitespace-pre-line rounded-xl bg-slate-50 p-3 text-sm text-slate-700">{sending.text}</p>
            <div className="flex flex-wrap gap-2">
              {sending.whatsapp && <a href={sending.whatsapp} target="_blank" rel="noreferrer" className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 px-3 text-sm font-semibold text-white"><MessageCircle className="h-4 w-4" />{L('Open WhatsApp', 'افتح واتساب')}</a>}
              <button type="button" onClick={() => { void navigator.clipboard?.writeText(sending.text); notify.success(L('Copied', 'اتنسخ')) }} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700"><Copy className="h-4 w-4" />{L('Copy the message', 'انسخ الرسالة')}</button>
              <a href={sending.url} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center justify-center rounded-xl border border-slate-200 px-3 text-sm font-semibold text-slate-700">{L('See it as the family', 'شوفه زي الأهل')}</a>
            </div>
            {sending.groupChanged && <p className="text-xs text-amber-700">{sending.hasGroup ? L('The group suggested before is full — the report now offers the next one with a seat.', 'الجروب اللي كان مقترح اتملى — التقرير بقى بيعرض اللي بعده اللي فيه مكان.') : L('The group suggested before is full and no other has a seat — call the family about the waiting list.', 'الجروب اللي كان مقترح اتملى ومفيش غيره فيه مكان — كلّم الأهل عن قايمة الانتظار.')}</p>}
            {!sending.whatsapp && <p className="text-xs text-amber-700">{L('The number is not a mobile — copy the message and send it another way.', 'الرقم مش موبايل — انسخ الرسالة وابعتها بطريقة تانية.')}</p>}
          </DialogContent>
        </Dialog>
      )}
    </PageFrame>
  )
}

/** S1341: a booked trial with no instructor — choose one on the card. */
function ChooseTeacher({ campusId, busy, onPick }: { campusId: string; busy: boolean; onPick: (teacherUserId: string) => void }) {
  const { data: o, isLoading } = useQuery({ queryKey: ['trial-options', campusId, ''], queryFn: () => fetchApi<Options>(`/api/trials/options?campusId=${campusId}&levelId=`) })
  return (
    <label className="flex flex-wrap items-center gap-2 rounded-xl bg-amber-50 p-2 text-sm font-semibold text-amber-900">
      {L('No instructor yet', 'من غير مدرب')}
      <select className={`${inp} min-w-40 flex-1`} value="" disabled={busy || isLoading} onChange={(e) => e.target.value && onPick(e.target.value)}>
        <option value="">{o && !o.teachers.length ? L('No instructors in this place', 'مفيش مدربين في المكان ده') : L('Choose the instructor…', 'اختار المدرب…')}</option>
        {o?.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
      </select>
    </label>
  )
}

const PREFILL = 'tn_trial_prefill'
const EMPTY = { childName: '', childDob: '', parentName: '', phone: '', campusId: '', levelId: '', classSectionId: '', teacherUserId: '', date: cairoToday(), time: '' }
function AddTrial({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState(() => { try { return { ...EMPTY, date: cairoToday(), ...(JSON.parse(sessionStorage.getItem(PREFILL) ?? '{}') as Partial<typeof EMPTY>) } } catch { return EMPTY } })
  useEffect(() => { sessionStorage.removeItem(PREFILL) }, [])
  const set = (k: keyof typeof v, x: string) => setV((o) => ({ ...o, [k]: x, ...(k === 'campusId' ? { teacherUserId: '', classSectionId: '' } : {}), ...(k === 'levelId' ? { classSectionId: '' } : {}) }))
  // S1345: the old lists stay while the new ones load (they emptied for a moment after each choice, and «Book» then did nothing)
  const { data: o, isPlaceholderData } = useQuery({ queryKey: ['trial-options', v.campusId, v.levelId], queryFn: () => fetchApi<Options>(`/api/trials/options?campusId=${v.campusId}&levelId=${v.levelId}`), placeholderData: (prev) => prev })
  const save = useMutation({
    mutationFn: (again: boolean) => fetchApi('/api/trials', { method: 'POST', body: JSON.stringify({ ...v, again, childDob: v.childDob || null, parentName: v.parentName || null, classSectionId: v.classSectionId || null, teacherUserId: v.teacherUserId || null, time: v.time || null }) }),
    onSuccess: () => { notify.success(L('Booked', 'اتحجزت')); onDone() },
    // S1343: the same child, mobile and day — a warning, the desk may still book it
    onError: async (e: Error) => {
      if (e instanceof ApiError && e.code === 'DUPLICATE') { if (await ask(e.message, { yes: L('Book it anyway', 'احجز برضه') })) save.mutate(true) } else notify.error(e.message)
    },
  })
  const lbl = 'block space-y-1 text-sm font-medium text-slate-700'
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{L('Book a trial lesson', 'احجز حصة تجريبية')}</DialogTitle></DialogHeader>
        <form className="grid gap-3 sm:grid-cols-2" onSubmit={(e) => { e.preventDefault(); if (!save.isPending) save.mutate(false) }}>
          <label className={lbl}>{L('Child’s name', 'اسم الطفل')}<input className={inp} value={v.childName} onChange={(e) => set('childName', e.target.value)} required /></label>
          <label className={lbl}>{L('Date of birth (optional)', 'تاريخ الميلاد (اختياري)')}<input type="date" className={inp} value={v.childDob} onChange={(e) => set('childDob', e.target.value)} /></label>
          <label className={lbl}>{L('Parent’s name', 'اسم ولي الأمر')}<input className={inp} value={v.parentName} onChange={(e) => set('parentName', e.target.value)} /></label>
          <label className={lbl}>{L('Parent’s mobile', 'موبايل ولي الأمر')}<input className={inp} dir="ltr" inputMode="tel" value={v.phone} onChange={(e) => set('phone', e.target.value)} required /></label>
          <label className={lbl}>{L('Place', 'المكان')}<select className={inp} value={v.campusId} onChange={(e) => set('campusId', e.target.value)} required><option value="">—</option>{o?.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={lbl}>{L('Level to try', 'المستوى اللي هيجرّبه')}<select className={inp} value={v.levelId} onChange={(e) => set('levelId', e.target.value)} required><option value="">—</option>{o?.levels.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={lbl}>{L('Inside a group (optional)', 'جوّه جروب (اختياري)')}<select className={inp} value={v.classSectionId} onChange={(e) => set('classSectionId', e.target.value)} disabled={!v.campusId || !v.levelId || isPlaceholderData}><option value="">{L('— alone / not in a group', '— لوحده / مش في جروب')}</option>{o?.groups.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={lbl}>{L('Instructor', 'المدرب')}<select className={inp} value={v.teacherUserId} onChange={(e) => set('teacherUserId', e.target.value)} disabled={!v.campusId || isPlaceholderData}><option value="">—</option>{o?.teachers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></label>
          <label className={lbl}>{L('Day', 'اليوم')}<input type="date" className={inp} value={v.date} onChange={(e) => set('date', e.target.value)} required /></label>
          <label className={lbl}>{L('Time', 'الساعة')}<input type="time" className={inp} value={v.time} onChange={(e) => set('time', e.target.value)} /></label>
          <button type="submit" disabled={save.isPending} className="min-h-11 rounded-xl bg-indigo-600 text-sm font-semibold text-white disabled:opacity-60 sm:col-span-2">{save.isPending ? L('Saving…', 'بيتحفظ…') : L('Book', 'احجز')}</button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function FillTrial({ row, onClose, onDone }: { row: Row; onClose: () => void; onDone: () => void }) {
  const [fit, setFit] = useState<string>('')
  const [enjoy, setEnjoy] = useState(0)
  const [strength, setStrength] = useState('')
  const [staffNote, setStaffNote] = useState('')
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/trials/${row.id}`, { method: 'PATCH', body: JSON.stringify({ action: 'fill', fit, enjoy, strength, staffNote: staffNote || null }) }),
    onSuccess: () => { notify.success(L('Saved — the report is ready', 'اتحفظ — التقرير جاهز')); onDone() }, onError: (e: Error) => notify.error(e.message),
  })
  const chip = (on: boolean) => `min-h-11 flex-1 rounded-xl border px-2 text-sm font-semibold ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-700'}`
  return (
    <Dialog open onOpenChange={(x) => !x && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>{row.childName} — {L('3 questions', '3 أسئلة')}</DialogTitle></DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (!save.isPending) save.mutate() }}>
          <div className="space-y-2"><p className="text-sm font-semibold text-slate-800">1. {L(`How did the level (${row.level}) fit?`, `المستوى (${row.level}) كان مناسب؟`)}</p>
            <div className="flex flex-wrap gap-2">{(['EASIER', 'RIGHT', 'STRONG'] as const).map((k) => <button key={k} type="button" onClick={() => setFit(k)} className={chip(fit === k)}>{L(FIT[k][0], FIT[k][1])}</button>)}</div></div>
          <div className="space-y-2"><p className="text-sm font-semibold text-slate-800">2. {L('How much did they enjoy it?', 'كان مبسوط قد إيه؟')}</p>
            <div className="flex gap-2">{ENJOY.map(([e, en, ar], i) => <button key={i} type="button" onClick={() => setEnjoy(i + 1)} className={chip(enjoy === i + 1)}>{e} {L(en, ar)}</button>)}</div></div>
          <label className="block space-y-2"><span className="text-sm font-semibold text-slate-800">3. {L('What did they do well? (one sentence the parent will read)', 'عمل إيه كويس؟ (جملة الأهل هيقروها)')}</span>
            <textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm" value={strength} onChange={(e) => setStrength(e.target.value)} placeholder={L('e.g. built the car alone and fixed the code when it stopped', 'مثلاً: ركّب العربية لوحده وصلّح الكود لما وقف')} required /></label>
          <label className="block space-y-1 text-sm text-slate-600">{L('A note for the team only (optional)', 'ملاحظة للفريق بس (اختياري)')}<input className={inp} value={staffNote} onChange={(e) => setStaffNote(e.target.value)} /></label>
          <button type="submit" disabled={save.isPending || !fit || !enjoy || strength.trim().length < 5} className="min-h-11 w-full rounded-xl bg-indigo-600 text-sm font-semibold text-white disabled:opacity-50">{save.isPending ? L('Saving…', 'بيتحفظ…') : L('Save — make the report', 'احفظ — اعمل التقرير')}</button>
        </form>
      </DialogContent>
    </Dialog>
  )
}
