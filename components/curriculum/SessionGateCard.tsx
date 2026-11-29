'use client'

/**
 * 2026-10-18: per session — what a student must finish here before the next session opens (owner: a setting per
 * session). A setting, so it can be changed on a published version too. Saved through /api/curriculum/sessions/[id]/gate.
 */

import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import type { SessionGate } from '@/lib/lms/gate'
import { Loader2, LockKeyhole } from 'lucide-react'

export function SessionGateCard({ sessionId, sessionNumber, gate, canEdit, hasHomework, hasQuiz, onSaved }: {
  sessionId: string; sessionNumber: number; gate: SessionGate | null; canEdit: boolean; hasHomework: boolean; hasQuiz: boolean; onSaved: () => void
}) {
  const [f, setF] = useState<SessionGate>({ content: !!gate?.content, homework: gate?.homework ?? null, minHomeworkPct: gate?.minHomeworkPct ?? null, quiz: !!gate?.quiz, minQuizPct: gate?.minQuizPct ?? null, op: gate?.op ?? 'ALL', minGapHours: gate?.minGapHours ?? null, videoPct: gate?.videoPct ?? null, activities: !!gate?.activities, minActivityPct: gate?.minActivityPct ?? null, daysSinceStart: gate?.daysSinceStart ?? null })
  const save = useMutation({
    mutationFn: (g: SessionGate | null) => fetchApi(`/api/curriculum/sessions/${sessionId}/gate`, { method: 'PUT', body: JSON.stringify({ gate: g }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const any = f.content || !!f.homework || f.quiz || !!f.minGapHours || !!f.videoPct || !!f.activities || !!f.daysSinceStart
  const int = (v: string, max: number) => (v === '' ? null : Math.min(max, Math.max(0, Math.round(Number(v) || 0))) || null)
  const num = (v: string) => (v === '' ? null : Math.min(100, Math.max(0, Number(v) || 0)))
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><LockKeyhole className="h-4 w-4 text-indigo-600" /> {L(`Before session ${sessionNumber + 1} opens`, `قبل ما الحصة ${sessionNumber + 1} تتفتح`)}</CardTitle>
        <CardDescription>{L('What a student must finish in this session first. Nothing ticked = the next session opens as usual. Later sessions wait too (no skipping).', 'الطالب لازم يخلّص إيه في الحصة دي الأول. من غير علامات = الحصة اللي بعدها بتتفتح عادي. والحصص اللي بعدها كمان بتستنى (مفيش تخطّي).')}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.content} onChange={(e) => setF({ ...f, content: e.target.checked })} /> {L('Finish every part of the lesson', 'يخلّص كل أجزاء الدرس')}</label>
        <div className={`space-y-1 ${hasHomework ? '' : 'opacity-60'}`}>
          <label className="flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.homework} onChange={(e) => setF({ ...f, homework: e.target.checked ? 'SUBMITTED' : null, minHomeworkPct: null })} /> {L('The homework', 'الواجب')}{!hasHomework && <span className="text-xs text-slate-400">{L(' (this session has no homework yet)', ' (الحصة دي لسه مفيهاش واجب)')}</span>}</label>
          {f.homework && (
            <div className="ms-6 flex flex-wrap items-center gap-3">
              <label className="flex items-center gap-1"><input type="radio" name={`hw-${sessionId}`} disabled={!canEdit} checked={f.homework === 'SUBMITTED'} onChange={() => setF({ ...f, homework: 'SUBMITTED', minHomeworkPct: null })} /> {L('handed in', 'يتسلّم')}</label>
              <label className="flex items-center gap-1"><input type="radio" name={`hw-${sessionId}`} disabled={!canEdit} checked={f.homework === 'GRADED'} onChange={() => setF({ ...f, homework: 'GRADED' })} /> {L('graded by the instructor', 'يتصحح من المدرب')}</label>
              {f.homework === 'GRADED' && <label className="flex items-center gap-1">{L('lowest score %', 'أقل درجة %')} <Input type="number" min={0} max={100} className="h-8 w-20" disabled={!canEdit} value={f.minHomeworkPct ?? ''} placeholder={L('any', 'أي')} onChange={(e) => setF({ ...f, minHomeworkPct: num(e.target.value) })} /></label>}
            </div>
          )}
        </div>
        <div className={`space-y-1 ${hasQuiz ? '' : 'opacity-60'}`}>
          <label className="flex items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.quiz} onChange={(e) => setF({ ...f, quiz: e.target.checked, minQuizPct: null })} /> {L('Pass the session quiz', 'ينجح في امتحان الحصة')}{!hasQuiz && <span className="text-xs text-slate-400">{L(' (this session has no quiz yet)', ' (الحصة دي لسه مفيهاش امتحان)')}</span>}</label>
          {f.quiz && <label className="ms-6 flex items-center gap-1">{L('lowest score % (empty = the quiz pass mark)', 'أقل درجة % (فاضي = درجة نجاح الامتحان)')} <Input type="number" min={0} max={100} className="h-8 w-20" disabled={!canEdit} value={f.minQuizPct ?? ''} onChange={(e) => setF({ ...f, minQuizPct: num(e.target.value) })} /></label>}
        </div>
        {/* S73 (owner 29/11): more conditions, and «all» or «any one» */}
        <label className="flex flex-wrap items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.videoPct} onChange={(e) => setF({ ...f, videoPct: e.target.checked ? 90 : null })} /> {L('Watch the lesson videos', 'يتفرج على فيديوهات الدرس')}{!!f.videoPct && <span className="flex items-center gap-1"> {L('at least', 'على الأقل')} <Input type="number" min={1} max={100} className="h-8 w-20" disabled={!canEdit} value={f.videoPct ?? ''} onChange={(e) => setF({ ...f, videoPct: int(e.target.value, 100) })} />%</span>}</label>
        <label className="flex flex-wrap items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.activities} onChange={(e) => setF({ ...f, activities: e.target.checked, minActivityPct: null })} /> {L('Finish the interactive items (H5P / HTML files)', 'يخلّص الأنشطة التفاعلية (H5P / ملفات HTML)')}{f.activities && <span className="flex items-center gap-1"> {L('lowest %', 'أقل %')} <Input type="number" min={0} max={100} className="h-8 w-20" disabled={!canEdit} placeholder={L('any', 'أي')} value={f.minActivityPct ?? ''} onChange={(e) => setF({ ...f, minActivityPct: int(e.target.value, 100) })} /></span>}</label>
        <label className="flex flex-wrap items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.minGapHours} onChange={(e) => setF({ ...f, minGapHours: e.target.checked ? 24 : null })} /> {L('Wait after finishing this lesson', 'يستنى بعد ما يخلّص الدرس ده')}{!!f.minGapHours && <span className="flex items-center gap-1"> <Input type="number" min={1} max={1440} className="h-8 w-20" disabled={!canEdit} value={f.minGapHours ?? ''} onChange={(e) => setF({ ...f, minGapHours: int(e.target.value, 1440) })} /> {L('hour(s)', 'ساعة')}</span>}</label>
        <label className="flex flex-wrap items-center gap-2"><input type="checkbox" disabled={!canEdit} checked={!!f.daysSinceStart} onChange={(e) => setF({ ...f, daysSinceStart: e.target.checked ? 7 : null })} /> {L('Days since the student started', 'أيام من بداية الطالب')}{!!f.daysSinceStart && <span className="flex items-center gap-1"> <Input type="number" min={1} max={3650} className="h-8 w-20" disabled={!canEdit} value={f.daysSinceStart ?? ''} onChange={(e) => setF({ ...f, daysSinceStart: int(e.target.value, 3650) })} /> {L('day(s)', 'يوم')}</span>}</label>
        <div className="flex flex-wrap items-center gap-3 rounded-lg bg-slate-50 p-2">
          <span className="text-xs font-medium text-slate-700">{L('Needs', 'محتاج')}:</span>
          <label className="flex items-center gap-1 text-xs"><input type="radio" name={`op-${sessionId}`} disabled={!canEdit} checked={f.op !== 'ANY'} onChange={() => setF({ ...f, op: 'ALL' })} /> {L('all the ticked conditions', 'كل الشروط اللي متعلّمة')}</label>
          <label className="flex items-center gap-1 text-xs"><input type="radio" name={`op-${sessionId}`} disabled={!canEdit} checked={f.op === 'ANY'} onChange={() => setF({ ...f, op: 'ANY' })} /> {L('any one of them', 'أي واحد فيهم')}</label>
        </div>
        <p className="text-xs text-slate-500">{L('If grading is late, whether the student waits is set in LMS settings. Instructors can open a lesson for one student if LMS settings allow it.', 'لو التصحيح اتأخر، الطالب يستنى ولا لأ ده من إعدادات المنصة. والمدرب يقدر يفتح الدرس لطالب معيّن لو الإعدادات سامحة.')}</p>
        {canEdit && (
          <div className="flex gap-2">
            <Button size="sm" disabled={save.isPending} onClick={() => save.mutate(any ? f : null)}>{save.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>
            {gate && <Button size="sm" variant="ghost" disabled={save.isPending} onClick={() => { setF({ content: false, homework: null, minHomeworkPct: null, quiz: false, minQuizPct: null, op: 'ALL', minGapHours: null, videoPct: null, activities: false, minActivityPct: null, daysSinceStart: null }); save.mutate(null) }}>{L('Remove the condition', 'شيل الشرط')}</Button>}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
