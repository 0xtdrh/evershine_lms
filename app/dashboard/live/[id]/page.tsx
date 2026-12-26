'use client'

/**
 * Item 8-أ — the instructor's remote (on his phone). The projector link opens the lesson on the classroom computer without his
 * account (S177). Next / back, «eyes on me», who waits to join, the wall of devices (S180), end + attendance (joined = present,
 * he confirms and saves through the normal attendance — owner 3/12).
 */
import { useEffect, useState } from 'react'
import { useParams } from 'next/navigation'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { LivePlanPanel } from '@/components/lesson-plan/LivePlanPanel'
import { Button } from '@/components/ui/button'
import { ArrowLeft, ArrowRight, Copy, Eye, EyeOff, MonitorUp } from 'lucide-react'

interface Live {
  feedback: number | null; feedbackNote: string | null
  id: string; code: string; displayToken: string; step: number; locked: boolean; endedAt: string | null; attendanceSavedAt: string | null
  group: { id: string; name: string }; lesson: { number: number; title: string; notes: string | null }
  steps: { id: string; type: string; titleEn: string | null; titleAr: string | null }[]
  joins: { studentId: string; name: string; viaAccount: boolean; approved: boolean; late: number; state: string; outside?: boolean }[]
  attendance: { studentEnrollmentId: string; studentId: string; name: string; status: string; late: number; joined: boolean }[]
}

const STATE: Record<string, [string, string, string]> = {
  FOLLOWING: ['Following', 'متابع', 'bg-emerald-100 text-emerald-800'],
  BEHIND: ['Behind', 'متأخر', 'bg-amber-100 text-amber-800'],
  AWAY: ['Left the page', 'خرج من الصفحة', 'bg-rose-100 text-rose-800'],
  GONE: ['Not connected', 'مش متصل', 'bg-slate-200 text-slate-600'],
  WAITING: ['Waiting', 'مستني', 'bg-sky-100 text-sky-800'],
}
const ST = ['PRESENT', 'LATE', 'ABSENT'] as const

function Feedback({ id, given, note }: { id: string; given: number | null; note: string | null }) {
  const qc = useQueryClient()
  const [text, setText] = useState(note ?? '')
  const send = useMutation({ mutationFn: (feedback: number) => fetchApi(`/api/live/${id}`, { method: 'PATCH', body: JSON.stringify({ feedback, feedbackNote: text || null }) }), onSuccess: () => { notify.success(L('Thank you!', 'شكرًا!')); qc.invalidateQueries({ queryKey: ['live', id] }) }, onError: (e: Error) => notify.error(e.message) })
  return (
    <div className="space-y-2 rounded-2xl border border-indigo-200 bg-indigo-50 p-3 text-sm">
      <p className="font-semibold text-indigo-900">{L('How did the live lesson go?', 'الحصة المباشرة مشيت إزاي؟')}</p>
      <textarea className="min-h-[60px] w-full rounded-md border border-slate-200 bg-white p-2" placeholder={L('What bothered you? (optional)', 'إيه اللي ضايقك؟ (اختياري)')} value={text} onChange={(e) => setText(e.target.value)} />
      <div className="grid grid-cols-3 gap-2">{[[3, '😀', L('Good', 'كويسة')], [2, '😐', L('So-so', 'نص نص')], [1, '😞', L('Bad', 'وحشة')]].map(([v, e, t]) => <button disabled={send.isPending} key={String(v)} type="button" onClick={() => send.mutate(Number(v))} className={`min-h-14 rounded-xl border-2 text-sm ${given === v ? 'border-indigo-600 bg-white font-semibold' : 'border-transparent bg-white/70'}`}><span className="block text-2xl">{e}</span>{t}</button>)}</div>
    </div>
  )
}

export default function LiveRemote() {
  const { pick } = useI18n()
  const { id } = useParams<{ id: string }>()
  const qc = useQueryClient()
  const key = ['live', id]
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Live>(`/api/live/${id}`), refetchInterval: 3000 })
  const act = useMutation({ mutationFn: (v: Record<string, unknown>) => fetchApi(`/api/live/${id}`, { method: 'PATCH', body: JSON.stringify(v) }), onSuccess: () => qc.invalidateQueries({ queryKey: key }), onError: (e: Error) => notify.error(e.message) })
  const [att, setAtt] = useState<Record<string, string>>({})
  useEffect(() => { if (data && !Object.keys(att).length) setAtt(Object.fromEntries(data.attendance.map((a) => [a.studentEnrollmentId, a.status]))) }, [data, att])
  const saveAtt = useMutation({
    mutationFn: async () => {
      await fetchApi('/api/enrollment-attendance', { method: 'POST', body: JSON.stringify({ classSectionId: data!.group.id, attendanceDate: cairoToday(), records: data!.attendance.map((a) => ({ studentEnrollmentId: a.studentEnrollmentId, status: att[a.studentEnrollmentId] ?? a.status })) }) })
      await fetchApi(`/api/live/${id}`, { method: 'PATCH', body: JSON.stringify({ attendanceSaved: true }) })
    },
    onSuccess: () => { notify.success(L('Attendance saved', 'الحضور اتحفظ')); qc.invalidateQueries({ queryKey: key }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <PageSkeleton variant="list" rows={4} />
  if (error || !data) return <p className="p-4 text-sm text-rose-600">{(error as Error)?.message}</p>
  const screen = typeof window !== 'undefined' ? `${window.location.origin}/live/screen/${data.displayToken}` : ''
  const step = data.steps[data.step]
  // who is here; nobody marked yet = the whole group
  const here = data.attendance.filter((a) => a.joined || (att[a.studentEnrollmentId] ?? a.status) !== 'ABSENT')
  const waiting = data.joins.filter((j) => !j.approved)
  const counts = data.joins.reduce<Record<string, number>>((m, j) => ({ ...m, [j.state]: (m[j.state] ?? 0) + 1 }), {})
  const ended = !!data.endedAt
  return (
    <div className="mx-auto max-w-xl space-y-3 p-3">
      <div>
        <p className="text-xs text-slate-500">{data.group.name} · {L('lesson', 'درس')} {data.lesson.number}</p>
        <h1 className="text-lg font-bold text-slate-900">{data.lesson.title}</h1>
      </div>
      {!ended && (
        <>
          <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-indigo-50 p-3">
            <span className="text-sm text-indigo-900">{L('Code', 'الكود')}: <b className="text-xl tracking-widest">{data.code}</b></span>
            <a href={screen} target="_blank" rel="noopener noreferrer" className="ms-auto inline-flex min-h-10 items-center gap-1 rounded-full bg-indigo-600 px-3 text-sm font-semibold text-white"><MonitorUp className="h-4 w-4" />{L('Open on the projector', 'افتح على البروجكتور')}</a>
            <button type="button" onClick={() => { navigator.clipboard?.writeText(screen); notify.success(L('Copied', 'اتنسخ')) }} className="inline-flex min-h-10 items-center gap-1 rounded-full border border-indigo-200 px-3 text-sm"><Copy className="h-4 w-4" />{L('Copy link', 'انسخ اللينك')}</button>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white p-3">
            {step ? <><p className="text-xs text-slate-500">{L('Now', 'دلوقتي')} {data.step + 1} / {data.steps.length}</p>
            <p className="text-base font-semibold text-slate-900">{pick(step.titleEn, step.titleAr) || step.type}</p>
            <div className="mt-3 grid grid-cols-2 gap-2">
              <Button size="lg" variant="outline" className="h-14 gap-1" disabled={data.step === 0 || act.isPending} onClick={() => act.mutate({ step: data.step - 1 })}><ArrowLeft className="h-5 w-5 rtl:rotate-180" />{L('Back', 'السابق')}</Button>
              <Button size="lg" className="h-14 gap-1" disabled={data.step >= data.steps.length - 1 || act.isPending} onClick={() => act.mutate({ step: data.step + 1 })}>{L('Next', 'اللي بعده')}<ArrowRight className="h-5 w-5 rtl:rotate-180" /></Button>
            </div></> : <p className="text-sm text-slate-600">{L('Nothing on the children’s screens in this session: follow the plan below.', 'مفيش حاجة على شاشات الأطفال في الحصة دي: امشي على الخطة اللي تحت.')}</p>}
            <Button disabled={act.isPending} size="lg" variant={data.locked ? 'default' : 'outline'} className="mt-2 h-12 w-full gap-1" onClick={() => act.mutate({ locked: !data.locked })}>{data.locked ? <EyeOff className="h-5 w-5" /> : <Eye className="h-5 w-5" />}{data.locked ? L('Free the screens', 'افتح الشاشات') : L('Eyes on me (lock screens)', 'كله يبص عليّا (اقفل الشاشات)')}</Button>
            {data.lesson.notes && <details className="mt-2 rounded-xl bg-amber-50 p-2 text-sm text-amber-900"><summary className="cursor-pointer font-semibold">{L('Your notes (only you)', 'ملاحظاتك (ليك بس)')}</summary><p className="mt-1 whitespace-pre-wrap">{data.lesson.notes}</p></details>}
          </div>
          <LivePlanPanel liveId={id} groupId={data.group.id} kids={(here.length ? here : data.attendance).map((a) => ({ studentId: a.studentId, name: a.name }))} />
          {waiting.length > 0 && (
            <div className="space-y-1.5 rounded-2xl border border-sky-200 bg-sky-50 p-3 text-sm">
              <div className="flex items-center justify-between"><b className="text-sky-900">{L('Waiting to join', 'مستنيين يدخلوا')} ({waiting.length})</b><button disabled={act.isPending} type="button" onClick={() => act.mutate({ approve: 'ALL' })} className="min-h-9 rounded-full bg-sky-600 px-3 text-xs font-semibold text-white">{L('Let all in', 'دخّل الكل')}</button></div>
              {waiting.some((w) => w.outside) && <p className="rounded-lg bg-amber-50 px-2 py-1 text-xs text-amber-800">{L('🏠 = joined from another network (not the classroom) — «Let all in» skips them; make sure the child is really here', '🏠 = داخل من شبكة تانية (مش شبكة الفصل) — «دخّل الكل» مش بيدخّلهم؛ اتأكد إن الطفل موجود فعلًا')}</p>}
              {waiting.map((w) => <div key={w.studentId} className="flex items-center gap-2"><span className="flex-1">{w.outside ? '🏠 ' : ''}{w.name}</span><button disabled={act.isPending} type="button" onClick={() => act.mutate({ approve: w.studentId })} className="min-h-9 rounded-full bg-white px-3 text-xs">{L('Let in', 'دخّله')}</button><button disabled={act.isPending} type="button" onClick={() => act.mutate({ refuse: w.studentId })} className="min-h-9 rounded-full px-3 text-xs text-rose-600">{L('Not him', 'مش هو')}</button></div>)}
            </div>
          )}
          <div className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
            <p className="mb-2 font-semibold">{L('Devices', 'الأجهزة')} · {Object.entries(counts).map(([k, n]) => `${pick(STATE[k][0], STATE[k][1])} ${n}`).join(' · ') || '—'}</p>
            <div className="flex flex-wrap gap-1.5">{data.joins.filter((j) => j.approved).map((j) => <span key={j.studentId} className={`rounded-full px-2.5 py-1 text-xs ${STATE[j.state][2]}`}>{j.name}{j.late ? ` ⏱${j.late}` : ''}</span>)}</div>
          </div>
          <Button disabled={act.isPending} variant="outline" className="w-full text-rose-700" onClick={() => act.mutate({ end: true })}>{L('End the live lesson', 'إنهي الحصة المباشرة')}</Button>
        </>
      )}
      {ended && <Feedback id={id} given={data.feedback} note={data.feedbackNote} />}
      <div className="space-y-1.5 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
        <p className="font-semibold">{L('Attendance (from who joined — check and save)', 'الحضور (من اللي دخلوا — راجع واحفظ)')}</p>
        {data.attendance.map((a) => (
          <div key={a.studentEnrollmentId} className="flex items-center gap-2">
            <span className="min-w-0 flex-1 truncate">{a.name}{a.joined ? ' ✓' : ''}</span>
            {ST.map((s) => <button key={s} type="button" onClick={() => setAtt({ ...att, [a.studentEnrollmentId]: s })} className={`min-h-9 rounded-full px-2.5 text-xs ${(att[a.studentEnrollmentId] ?? a.status) === s ? (s === 'ABSENT' ? 'bg-rose-600 text-white' : s === 'LATE' ? 'bg-amber-500 text-white' : 'bg-emerald-600 text-white') : 'bg-slate-100 text-slate-600'}`}>{s === 'PRESENT' ? L('Present', 'حاضر') : s === 'LATE' ? L('Late', 'متأخر') : L('Absent', 'غايب')}</button>)}
          </div>
        ))}
        <Button className="mt-1 w-full" disabled={saveAtt.isPending} onClick={() => saveAtt.mutate()}>{data.attendanceSavedAt ? L('Save again', 'احفظ تاني') : L('Save attendance', 'احفظ الحضور')}</Button>
        <Link href="/dashboard/teacher/attendance" className="block text-center text-xs text-slate-500">{L('Open the attendance screen', 'افتح شاشة الحضور')}</Link>
      </div>
    </div>
  )
}
