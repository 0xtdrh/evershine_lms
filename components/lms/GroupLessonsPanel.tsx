'use client'

/**
 * LMS L2: the group's lessons inside the attendance screen — today's plan, open / lock each lesson, how lessons open,
 * group-only notes. Only the instructor, a confirmed substitute and managers get it; for anyone else (e.g. a
 * secretary) the API answers 403 and nothing is shown (owner 2026-10-09: secretaries see attendance only).
 */

import { ask } from '@/components/ui/confirm-dialog'
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Markdown } from '@/components/curriculum/BlockView'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { ExamSheet } from '@/components/exam/ExamSheet'
import { BookOpen, ChevronDown, ChevronUp, ExternalLink, Loader2, Lock, LockOpen, Trash2 } from 'lucide-react'

interface Sess {
  id: string; number: number; titleEn: string; titleAr: string; objectivesEn: string | null; objectivesAr: string | null
  open: boolean; current: boolean; inThisGroup: boolean; override: 'OPEN' | 'LOCKED' | null; scheduledAt: string | null; reason?: string; workKind?: string
  gate?: { content?: boolean; homework?: string | null; quiz?: boolean } | null
}
interface Data {
  edition: { id: string; number: number } | null; newerEdition?: { id: string; number: number } | null; mode: string; defaultMode: string; modeSource: 'GROUP' | 'LEVEL' | 'COMPANY'
  range: { from: number; to: number }; heldCount: number; sessions: Sess[]
  notes: { id: string; sessionNumber: number; body: string; url: string | null }[]
  portalOn: boolean; canChangeMode: boolean; modes: string[]
  /** S102 */ lessonDisplay?: string | null; instructorDisplay?: boolean; canChangeDisplay?: boolean; canLockDisplay?: boolean
}

export const MODE_LABELS: Record<string, string> = {
  ALL: 'All lessons open at once', SCHEDULE: 'At the session time', ATTENDANCE: 'When attendance is recorded',
  MANUAL: 'The instructor opens each lesson', PREVIOUS: 'After the student finishes the previous lesson',
}
const MODE_AR: Record<string, string> = {
  ALL: 'كل الدروس مفتوحة مرة واحدة', SCHEDULE: 'في معاد الحصة', ATTENDANCE: 'أول ما الحضور يتسجل',
  MANUAL: 'المدرب يفتح كل درس', PREVIOUS: 'بعد ما الطالب يخلّص الدرس اللي قبله',
}
/** Way of opening lessons, in the page language. */
export const modeLabel = (m: string) => L(MODE_LABELS[m] ?? m, MODE_AR[m] ?? MODE_LABELS[m] ?? m)

/** S639: «do it at home» on a session — how many families did it; the instructor may switch it off for this group. */
type HomeAct = { off: number[]; done: Record<string, number>; sessions: { id: string; number: number }[] }
function HomeActivityChip({ groupId, s, info }: { groupId: string; s: { id: string; number: number }; info: HomeAct | undefined }) {
  const qc = useQueryClient()
  const toggle = useMutation({
    mutationFn: (off: boolean) => fetchApi(`/api/groups/${groupId}/home-activity`, { method: 'PUT', body: JSON.stringify({ sessionNumber: s.number, off }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['group-home-activity', groupId] }),
    onError: (e: Error) => notify.error(e.message),
  })
  if (!info?.sessions.some((x) => x.id === s.id)) return null
  const off = info.off.includes(s.number)
  const n = info.done[s.id] ?? 0
  return (
    <button type="button" disabled={toggle.isPending} onClick={() => toggle.mutate(!off)} title={off ? L('Switched off for this group — tap to show it', 'مقفول للجروب ده — دوس علشان يظهر') : L('Families see it after the session — tap to switch off for this group', 'العائلات بتشوفه بعد الحصة — دوس علشان تقفله للجروب ده')}
      className={`h-7 rounded-full border px-2 text-[11px] ${off ? 'border-slate-200 bg-slate-50 text-slate-400 line-through' : 'border-emerald-200 bg-emerald-50 text-emerald-700'}`} data-testid="home-activity-chip">
      🏠 {L('At home', 'في البيت')}{!off && n > 0 ? ` · ${n} 👍` : ''}
    </button>
  )
}

function StartLive({ groupId, sessionId }: { groupId: string; sessionId: string }) {
  const start = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/live', { method: 'POST', body: JSON.stringify({ groupId, sessionId }) }),
    onSuccess: (r) => { window.location.href = `/dashboard/live/${r.id}` },
    onError: (e: Error) => notify.error(e.message),
  })
  return <Button size="sm" className="gap-1" disabled={start.isPending} onClick={() => start.mutate()}>📽️ {L('Start the live lesson', 'ابدأ الحصة المباشرة')}</Button>
}

export function GroupLessonsPanel({ groupId }: { groupId: string }) {
  const { pick } = useI18n()
  const qc = useQueryClient()
  const { data: homeAct } = useQuery({ queryKey: ['group-home-activity', groupId], queryFn: () => fetchApi<HomeAct>(`/api/groups/${groupId}/home-activity`), staleTime: 60_000, retry: false })
  const [expanded, setExpanded] = useState(false)
  const [noteFor, setNoteFor] = useState<number | null>(null)
  const [note, setNote] = useState('')
  const [url, setUrl] = useState('')
  const key = ['group-lessons', groupId]
  const { data, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/groups/${groupId}/lessons`), enabled: !!groupId, retry: false })
  const refresh = () => qc.invalidateQueries({ queryKey: key })
  const [examFor, setExamFor] = useState<string | null>(null)
  const [gateFor, setGateFor] = useState<number | null>(null)
  const act = useMutation({
    mutationFn: (b: object) => fetchApi(`/api/groups/${groupId}/lessons`, { method: 'PATCH', body: JSON.stringify(b) }),
    onSuccess: refresh, onError: (e: Error) => notify.error(e.message),
  })
  const addNote = useMutation({
    mutationFn: () => fetchApi(`/api/groups/${groupId}/lessons/notes`, { method: 'POST', body: JSON.stringify({ sessionNumber: noteFor, body: note, url: url || null }) }),
    onSuccess: () => { setNote(''); setUrl(''); setNoteFor(null); notify.success(L('Note added', 'الملاحظة اتضافت')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const delNote = useMutation({ mutationFn: (id: string) => fetchApi(`/api/groups/${groupId}/lessons/notes?noteId=${id}`, { method: 'DELETE' }), onSuccess: refresh })

  if (error || !data) return null // not allowed (e.g. secretary) or still loading
  if (!data.edition) {
    return <Card><CardContent className="pt-4 text-sm text-slate-500"><BookOpen className="me-1 inline h-4 w-4" /> {L('No published curriculum for this level yet.', 'لسه مفيش منهج منشور للمستوى ده.')}</CardContent></Card>
  }
  const mine = data.sessions.filter((s) => s.inThisGroup)
  const today = data.sessions.find((s) => s.number === Math.min(data.range.to, data.range.from + data.heldCount)) ?? mine[mine.length - 1]
  const list = expanded ? data.sessions : mine
  return (
    <Card className="border-indigo-100">
      <CardHeader className="pb-2">
        <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
          <span className="flex items-center gap-2"><BookOpen className="h-5 w-5 text-indigo-600" /> {L('Lesson plan', 'خطة الحصة')} <span className="text-xs font-normal text-slate-400">{L('curriculum', 'المنهج')} v{data.edition.number} · {L('sessions', 'الحصص')} {data.range.from}–{data.range.to}</span></span>
          {data.canChangeMode ? (
            <Select value={data.modeSource === 'GROUP' ? data.mode : 'DEFAULT'} onValueChange={(m) => act.mutate({ mode: m === 'DEFAULT' ? null : m })}>
              <SelectTrigger className="h-8 w-64 text-xs"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="DEFAULT">{L('Default', 'الافتراضي')}: {modeLabel(data.defaultMode)}</SelectItem>
                {data.modes.map((m) => <SelectItem key={m} value={m}>{modeLabel(m)}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : <span className="text-xs font-normal text-slate-500">{modeLabel(data.mode)}</span>}
        </CardTitle>
        {data.newerEdition && (
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-sky-200 bg-sky-50 p-2 text-xs text-sky-800">
            <span>{L(`A newer curriculum (v${data.newerEdition.number}) is published. This group still uses v${data.edition.number}.`, `فيه نسخة منهج أحدث (v${data.newerEdition.number}) اتنشرت. الجروب ده لسه على v${data.edition.number}.`)}</span>
            {data.canChangeMode && (
              <Button size="sm" className="h-7 text-xs" disabled={act.isPending} onClick={async () => { if ((await ask(L(`Move this group to version ${data.newerEdition!.number}? Students' ticks move to the matching items; open/lock and notes stay.`, `تنقل الجروب للنسخة ${data.newerEdition!.number}؟ علامات «خلصت» بتنتقل، والفتح/القفل والملاحظات بيفضلوا.`)))) act.mutate({ useLatest: true }) }}>
                {L('Move group to', 'انقل الجروب لـ')} v{data.newerEdition.number}
              </Button>
            )}
          </div>
        )}
        {/* S102 (owner 29/11): how lessons are shown for this group (lockable per instructor / per group) */}
        <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
          <span className="text-slate-500">{L('Lessons shown', 'عرض الدروس')}:</span>
          {data.canChangeDisplay ? (
            <select className="h-8 rounded border px-1" value={data.lessonDisplay ?? ''} onChange={(e) => act.mutate({ display: e.target.value || null })} aria-label={L('Lessons shown', 'عرض الدروس')}>
              <option value="">{L('As the lesson says', 'زي ما الدرس محدد')}</option>
              <option value="SCROLL">{L('One under the other', 'تحت بعض')}</option>
              <option value="STEPS">{L('One at a time', 'خطوة خطوة')}</option>
              <option value="PAGES">{L('Pages', 'صفحات')}</option>
            </select>
          ) : <span className="font-medium text-slate-700">{data.lessonDisplay ? ({ SCROLL: L('One under the other', 'تحت بعض'), STEPS: L('One at a time', 'خطوة خطوة'), PAGES: L('Pages', 'صفحات') } as Record<string, string>)[data.lessonDisplay] : L('As the lesson says', 'زي ما الدرس محدد')}{!data.canChangeDisplay ? ` · ${L('locked', 'مقفولة')}` : ''}</span>}
          {data.canLockDisplay && <label className="flex items-center gap-1"><input type="checkbox" checked={data.instructorDisplay === false} onChange={(e) => act.mutate({ instructorDisplay: !e.target.checked })} /> {L('Lock it for the instructor of this group', 'اقفلها على مدرب الجروب ده')}</label>}
        </div>
        {!data.portalOn && <p className="text-xs text-amber-700">{L("Students don't see lessons yet — the LMS is switched off in Platform.", 'الطلبة لسه مش شايفين الدروس — المنصة متقفلة من Platform.')}</p>}
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {today && (
          <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3">
            <p className="text-xs font-semibold uppercase text-indigo-700">{L('Next / current lesson · session', 'الدرس الجاي / الحالي · الحصة')} {today.number}</p>
            <p className="font-semibold text-slate-800">{pick(today.titleEn, today.titleAr)}</p>
            {pick(today.objectivesEn, today.objectivesAr) && <Markdown text={pick(today.objectivesEn, today.objectivesAr)} />}
            <Link href={`/dashboard/curriculum/session/${today.id}`} className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-600 underline"><ExternalLink className="h-3 w-3" /> {L('Full plan (instructor notes, content)', 'الخطة كاملة (ملاحظات المدرب والمحتوى)')}</Link>
            {/* Item 8-أ (owner 3/12): the live classroom — projector + students' devices follow the instructor */}
            <div className="mt-2"><StartLive groupId={groupId} sessionId={today.id} /></div>
          </div>
        )}
        <div className="space-y-1">
          {list.map((s) => (
            <div key={s.id} className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-2 py-1.5 ${s.inThisGroup ? 'border-slate-200' : 'border-slate-100 opacity-70'}`}>
              <span className="min-w-0">
                <span className="font-semibold text-slate-500">{s.number}.</span> {pick(s.titleEn, s.titleAr)}
                <span className={`ms-2 rounded-full border px-1.5 text-[10px] ${s.open ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-slate-200 bg-slate-50 text-slate-500'}`}>{s.open ? L('open', 'مفتوح') : L('locked', 'مقفول')}{s.override ? L(' (by hand)', ' (يدوي)') : ''}</span>
                {data.notes.filter((n) => n.sessionNumber === s.number).map((n) => (
                  <span key={n.id} className="mt-1 flex items-start gap-1 text-xs text-amber-800">📝 {n.body}{n.url ? ` (${n.url})` : ''} <button disabled={delNote.isPending} type="button" aria-label={L('Remove note', 'شيل الملاحظة')} onClick={() => delNote.mutate(n.id)}><Trash2 className="h-3 w-3" /></button></span>
                ))}
              </span>
              <span className="flex items-center gap-1">
                {!s.open && <Button disabled={act.isPending} size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => act.mutate({ sessionNumber: s.number, action: 'open' })}><LockOpen className="h-3 w-3" /> {L('Open', 'افتح')}</Button>}
                {s.open && <Button disabled={act.isPending} size="sm" variant="outline" className="h-7 gap-1 px-2 text-xs" onClick={() => act.mutate({ sessionNumber: s.number, action: 'lock' })}><Lock className="h-3 w-3" /> {L('Lock', 'اقفل')}</Button>}
                {s.override && <Button disabled={act.isPending} size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => act.mutate({ sessionNumber: s.number, action: 'auto' })}>{L('Automatic', 'تلقائي')}</Button>}
                <HomeActivityChip groupId={groupId} s={s} info={homeAct} />
                <Button size="sm" variant="ghost" className="h-7 px-2 text-xs" onClick={() => setNoteFor(noteFor === s.number ? null : s.number)}>{L('+ Note', '+ ملاحظة')}</Button>
                {s.workKind === 'EXAM' && <Button size="sm" variant="ghost" className="h-7 px-2 text-xs text-rose-700" onClick={() => setExamFor(examFor === s.id ? null : s.id)}>{L('Exam marks', 'درجات الامتحان')}</Button>}
                {s.gate && <Button size="sm" variant="ghost" className="h-7 gap-1 px-2 text-xs text-indigo-700" onClick={() => setGateFor(gateFor === s.number ? null : s.number)}><Lock className="h-3 w-3" /> {L('Who finished?', 'مين خلّص؟')}</Button>}
              </span>
              {examFor === s.id && <ExamSheet groupId={groupId} sessionId={s.id} />}
              {gateFor === s.number && <GateStudents groupId={groupId} sessionNumber={s.number} />}
              {noteFor === s.number && (
                <div className="flex w-full flex-wrap gap-2">
                  <Input className="h-8 flex-1" placeholder={L('Note for this group only (students see it in the lesson)', 'ملاحظة للجروب ده بس (الطلبة بيشوفوها في الدرس)')} value={note} onChange={(e) => setNote(e.target.value)} />
                  <Input className="h-8 w-56" placeholder={L('https://… (optional)', 'https://… (اختياري)')} value={url} onChange={(e) => setUrl(e.target.value)} />
                  <Button size="sm" disabled={!note.trim() || addNote.isPending} onClick={() => addNote.mutate()}>{L('Add', 'إضافة')}</Button>
                </div>
              )}
            </div>
          ))}
        </div>
        {data.sessions.length > mine.length && (
          <button type="button" className="inline-flex items-center gap-1 text-xs text-indigo-600" onClick={() => setExpanded(!expanded)}>
            {expanded ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />} {expanded ? L('Only this month', 'الشهر ده بس') : L('Whole level', 'المستوى كله')}
          </button>
        )}
      </CardContent>
    </Card>
  )
}

/** 2026-10-18: students held back by this session's gate; the instructor may open the next session for one of them. */
function GateStudents({ groupId, sessionNumber }: { groupId: string; sessionNumber: number }) {
  const qc = useQueryClient()
  const key = ['lesson-gate', groupId, sessionNumber]
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<{ gate: unknown; canOpen: boolean; students: { studentId: string; name: string; met: boolean; missing: string[]; openedByHand: boolean }[] }>(`/api/groups/${groupId}/lessons/gate?session=${sessionNumber}`) })
  const toggle = useMutation({
    mutationFn: (b: { studentId: string; open: boolean }) => fetchApi(`/api/groups/${groupId}/lessons/gate`, { method: 'POST', body: JSON.stringify({ ...b, sessionNumber: sessionNumber + 1 }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['group-lessons', groupId] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const MISS: Record<string, [string, string]> = { CONTENT: ['lesson not finished', 'الدرس مخلصش'], HOMEWORK: ['homework not handed in', 'الواجب ماتسلمش'], HOMEWORK_GRADE: ['homework waiting for grading', 'الواجب مستني تصحيح'], HOMEWORK_SCORE: ['homework score too low', 'درجة الواجب أقل من المطلوب'], QUIZ: ['quiz not passed', 'مانجحش في الامتحان'] }
  if (isLoading || !data) return <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
  const waiting = data.students.filter((x) => !x.met)
  return (
    <div className="w-full space-y-1 rounded-lg border border-indigo-100 bg-indigo-50/40 p-2 text-xs">
      <p className="font-semibold text-indigo-800">{L(`${data.students.length - waiting.length} of ${data.students.length} finished — session ${sessionNumber + 1} is waiting for:`, `${data.students.length - waiting.length} من ${data.students.length} خلّصوا — الحصة ${sessionNumber + 1} مستنية:`)}</p>
      {!waiting.length && <p className="text-emerald-700">{L('Everyone finished.', 'الكل خلّص.')}</p>}
      {waiting.map((x) => (
        <div key={x.studentId} className="flex flex-wrap items-center justify-between gap-2">
          <span>{x.name} <span className="text-slate-500">· {x.missing.map((m) => L(MISS[m]?.[0] ?? m, MISS[m]?.[1] ?? m)).join('، ')}</span></span>
          {data.canOpen && (x.openedByHand
            ? <Button size="sm" variant="ghost" className="h-6 px-2 text-xs" disabled={toggle.isPending} onClick={() => toggle.mutate({ studentId: x.studentId, open: false })}>{L('Opened by hand — undo', 'مفتوح يدوي — رجّعه')}</Button>
            : <Button size="sm" variant="outline" className="h-6 gap-1 px-2 text-xs" disabled={toggle.isPending} onClick={() => toggle.mutate({ studentId: x.studentId, open: true })}><LockOpen className="h-3 w-3" /> {L(`Open session ${sessionNumber + 1} for this student`, `افتح الحصة ${sessionNumber + 1} للطالب ده`)}</Button>)}
        </div>
      ))}
    </div>
  )
}
