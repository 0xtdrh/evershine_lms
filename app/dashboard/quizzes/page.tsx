'use client'

/**
 * LMS L4: quizzes of a group for the people who run it — open / close (e.g. the final exam in the last session),
 * every student's score, review written-code answers, paper exam (typed score + scan), item analysis.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { CodeBlock } from '@/components/quizzes/CodeBlock'
import { typeLabel } from '@/components/quizzes/QuestionEditor'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { BarChart3, FileUp, ListChecks, Loader2, Lock, LockOpen, Paperclip } from 'lucide-react'

interface GroupRow { id: string; label: string; course: string; level: string }
interface Quiz {
  blockId: string; sessionNumber: number; lessonOpen: boolean; titleEn: string | null; titleAr: string | null; kind: string; allowPaper: boolean
  needsOpen: boolean; open: boolean; closesAt: string | null; passMark: number; toReview: string[]
  results: { studentId: string; tries: number; paper: boolean; inProgress: boolean; waiting: boolean; reviewId: string | null; result: { score: number; max: number; percent: number } | null }[]
}
interface Data { quizzes: Quiz[]; students: { id: string; name: string }[] }

function Review({ attemptId, onDone }: { attemptId: string; onDone: () => void }) {
  const { data } = useQuery({ queryKey: ['quiz-review', attemptId], queryFn: () => fetchApi<{ studentName: string; questions: { id: string; type: string; textEn: string; points: number; code?: string; language?: string }[]; answers: Record<string, unknown>; detail: { id: string; points: number; correct: boolean; review?: boolean }[] | null; feedback: string | null }>(`/api/quizzes/review/${attemptId}`) })
  const [points, setPoints] = useState<Record<string, number>>({})
  const [feedback, setFeedback] = useState('')
  useEffect(() => { if (data) setFeedback(data.feedback ?? '') }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/quizzes/review/${attemptId}`, { method: 'POST', body: JSON.stringify({ points, feedback: feedback || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onDone() }, onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  return (
    <div className="space-y-3 text-sm">
      <p className="font-semibold">{data.studentName}</p>
      {data.questions.map((q, i) => {
        const d = data.detail?.find((x) => x.id === q.id)
        const a = data.answers?.[q.id] as { code?: string; results?: { id: string; passed: boolean }[] } | string | undefined
        return (
          <div key={q.id} className={`space-y-1 rounded-lg border p-2 ${d?.review ? 'border-violet-300 bg-violet-50/40' : 'border-slate-100'}`}>
            <p className="text-xs text-slate-500">{L('Q', 'س')}{i + 1} · {typeLabel(q.type)} · {d?.points ?? 0}/{q.points}</p>
            <p>{q.textEn}</p>
            {q.type === 'WRITE_CODE' ? (
              <>
                <CodeBlock code={typeof a === 'object' && a?.code ? a.code : '(no code)'} language={q.language} />
                <p className="text-xs text-slate-500">{L('Tests passed in the browser', 'الاختبارات اللي عدّت في المتصفح')}: {typeof a === 'object' ? (a?.results ?? []).filter((x) => x.passed).length : 0}</p>
                <label className="flex items-center gap-2 text-xs">{L('Points', 'الدرجة')} <Input type="number" min={0} max={q.points} className="h-8 w-20" defaultValue={d?.points ?? 0} onChange={(e) => setPoints({ ...points, [q.id]: Number(e.target.value) })} /> / {q.points}</label>
              </>
            ) : <p className="text-xs text-slate-600">{L('Answer', 'الإجابة')}: {typeof a === 'object' ? JSON.stringify(a) : String(a ?? '—')}</p>}
          </div>
        )
      })}
      <textarea className="min-h-[70px] w-full rounded-md border border-slate-200 bg-white p-2" placeholder={L('Feedback', 'تعليق')} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      <div className="flex justify-end"><Button disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button></div>
    </div>
  )
}

function Paper({ groupId, quiz, students, onDone }: { groupId: string; quiz: Quiz; students: Data['students']; onDone: () => void }) {
  const [studentId, setStudentId] = useState('')
  const [score, setScore] = useState('')
  const [max, setMax] = useState('100')
  const [feedback, setFeedback] = useState('')
  const [files, setFiles] = useState<{ publicId: string; resourceType: 'image' | 'raw'; format?: string; originalName?: string }[]>([])
  const [uploading, setUploading] = useState(false)
  const upload = async (list: FileList | null) => {
    if (!list?.length) return
    setUploading(true)
    try {
      for (const f of Array.from(list).slice(0, 5)) {
        const s = await fetchApi<{ timestamp: number; signature: string; cloudName: string; apiKey: string; folder: string; allowedFormats: string; type: string }>(`/api/groups/${groupId}/quizzes/scan-sign`, { method: 'POST' })
        const fd = new FormData()
        for (const [k, v] of Object.entries({ file: f, api_key: s.apiKey, timestamp: String(s.timestamp), signature: s.signature, folder: s.folder, allowed_formats: s.allowedFormats, type: s.type })) fd.append(k, v as Blob | string)
        const res = await fetch(`https://api.cloudinary.com/v1_1/${s.cloudName}/auto/upload`, { method: 'POST', body: fd })
        const j = await res.json()
        if (!res.ok) throw new Error(j?.error?.message || L('Upload failed', 'الرفع فشل'))
        setFiles((x) => [...x, { publicId: j.public_id, resourceType: j.resource_type === 'image' ? 'image' : 'raw', format: j.format, originalName: f.name }])
      }
    } catch (e) { notify.error((e as Error).message) } finally { setUploading(false) }
  }
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/groups/${groupId}/quizzes/paper`, { method: 'POST', body: JSON.stringify({ blockId: quiz.blockId, studentId, score: Number(score), maxScore: Number(max), scanFiles: files, feedback: feedback || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setStudentId(''); setScore(''); setFiles([]); setFeedback(''); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-3 text-sm">
      <Select value={studentId} onValueChange={setStudentId}>
        <SelectTrigger><SelectValue placeholder={L('Student', 'الطالب')} /></SelectTrigger>
        <SelectContent>{students.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}{quiz.results.find((r) => r.studentId === s.id)?.paper ? L(' (has a paper result)', ' (ليه نتيجة ورقية)') : ''}</SelectItem>)}</SelectContent>
      </Select>
      <div className="flex items-center gap-2">{L('Score', 'الدرجة')} <Input type="number" className="h-9 w-24" value={score} onChange={(e) => setScore(e.target.value)} /> {L('out of', 'من')} <Input type="number" className="h-9 w-24" value={max} onChange={(e) => setMax(e.target.value)} /></div>
      <label className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-slate-200 px-3 py-1.5 text-xs">{uploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <FileUp className="h-4 w-4" />} {L('Scan of the paper (photo / PDF)', 'سكان الورقة (صورة / PDF)')}<input type="file" accept="image/*,.pdf" multiple className="hidden" onChange={(e) => upload(e.target.files)} /></label>
      {files.map((f) => <p key={f.publicId} className="flex items-center gap-1 text-xs"><Paperclip className="h-3 w-3" /> {f.originalName}</p>)}
      <textarea className="min-h-[60px] w-full rounded-md border border-slate-200 bg-white p-2" placeholder={L('Feedback (optional)', 'تعليق (اختياري)')} value={feedback} onChange={(e) => setFeedback(e.target.value)} />
      <div className="flex justify-end"><Button disabled={!studentId || score === '' || uploading || save.isPending} onClick={() => save.mutate()}>{L('Save paper result', 'احفظ النتيجة الورقية')}</Button></div>
    </div>
  )
}

function Analysis({ groupId, blockId }: { groupId: string; blockId: string }) {
  const { data } = useQuery({ queryKey: ['quiz-analysis', groupId, blockId], queryFn: () => fetchApi<{ id: string; textEn: string; textAr: string; type: string; answered: number; percentCorrect: number | null; commonWrong: string | null; commonWrongAr: string | null }[]>(`/api/quizzes/analysis?b=${blockId}&g=${groupId}`) })
  if (!data) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  if (!data.length) return <p className="text-sm text-slate-500">{L('No finished tries yet.', 'لسه مفيش محاولات خلصت.')}</p>
  return (
    <table className="w-full text-xs">
      <thead><tr className="text-start text-slate-500"><th className="p-1 text-start">{L('Question (hardest first)', 'السؤال (الأصعب الأول)')}</th><th className="p-1">{L('Answered', 'جاوبوا')}</th><th className="p-1">{L('Correct', 'صح')}</th><th className="p-1 text-start">{L('Most chosen wrong answer', 'أكتر إجابة غلط اتختارت')}</th></tr></thead>
      <tbody>{data.map((r) => <tr key={r.id} className="border-t border-slate-100"><td className="p-1">{L(r.textEn, r.textAr) || typeLabel(r.type)}</td><td className="p-1 text-center">{r.answered}</td><td className={`p-1 text-center font-semibold ${(r.percentCorrect ?? 100) < 50 ? 'text-rose-600' : 'text-emerald-700'}`}>{r.percentCorrect ?? '—'}%</td><td className="p-1">{(r.commonWrong && L(r.commonWrong, r.commonWrongAr ?? r.commonWrong)) ?? '—'}</td></tr>)}</tbody>
    </table>
  )
}

/** L5: the group's interactive (H5P) activities with each student's best result. */
function Activities({ groupId }: { groupId: string }) {
  const { pick } = useI18n()
  const { data } = useQuery({ queryKey: ['group-h5p', groupId], queryFn: () => fetchApi<{ activities: { blockId: string; type?: string; sessionNumber: number | null; titleEn: string | null; titleAr: string | null; results: { studentId: string; percent: number | null; completed: boolean; attempts: number; flag?: string | null; answers?: { id: string; question: string; answer: string; firstCorrect: boolean; tries: number }[] }[] }[]; students: { id: string; name: string }[] }>(`/api/groups/${groupId}/h5p`) })
  const [open, setOpen] = useState<string | null>(null)
  if (!data?.activities.length) return null
  return (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{L('Interactive activities (H5P / HTML files / interactive videos)', 'الأنشطة التفاعلية (H5P / ملفات HTML / فيديو تفاعلي)')}</CardTitle></CardHeader>
      <CardContent className="space-y-3 text-sm">
        {data.activities.map((a) => (
          <div key={a.blockId} className="space-y-1">
            <p className="font-medium text-slate-800">{a.type === 'VIDEO' && '🎬 '}{pick(a.titleEn, a.titleAr) || (a.type === 'VIDEO' ? L('Interactive video', 'فيديو تفاعلي') : L('Activity', 'نشاط'))}{a.sessionNumber ? ` · ${L('session', 'حصة')} ${a.sessionNumber}` : ''} <span className="text-xs font-normal text-slate-400">({a.results.filter((r) => r.completed).length} / {data.students.length} {L('done', 'خلّصوا')})</span></p>
            <div className="flex flex-wrap gap-1">
              {data.students.map((st) => {
                const r = a.results.find((x) => x.studentId === st.id)
                const k = `${a.blockId}:${st.id}`
                return <button type="button" key={st.id} disabled={!r?.answers?.length} onClick={() => setOpen(open === k ? null : k)} className={`rounded-full border px-2 py-0.5 text-xs ${!r ? 'border-slate-200 text-slate-400' : r.flag ? 'border-rose-300 bg-rose-50 text-rose-700' : (r.percent ?? 100) >= 50 ? 'border-emerald-200 bg-emerald-50 text-emerald-700' : 'border-amber-200 bg-amber-50 text-amber-700'}`}>{st.name}: {r ? (r.percent != null ? `${r.percent}%` : '✓') : '—'}{r?.flag ? ` ⚠ ${r.flag === 'FAST' ? L('too fast', 'سريع جدًا') : r.flag === 'NOPLAY' ? L('never opened', 'ماتفتحش') : L('does not match', 'مش متطابقة')}` : ''}</button>
              })}
            </div>
            {/* S84 / S100: the answers of the opened student, and why a score is flagged (it never counts in the grade) */}
            {data.students.map((st) => {
              const r = a.results.find((x) => x.studentId === st.id)
              if (open !== `${a.blockId}:${st.id}` || !r?.answers?.length) return null
              return (
                <ul key={st.id} className="space-y-0.5 rounded-lg bg-slate-50 p-2 text-xs">
                  {r.flag && <li className="text-rose-700">{L('Flagged: the score looks wrong (done seconds after opening, or more than the answers recorded). It does not count in the grade.', 'متعلّمة: الدرجة شكلها مش مظبوط (خلّص بعد ثواني من الفتح، أو أكتر من الإجابات المتسجلة). مش بتتحسب في الدرجة.')}</li>}
                  {r.answers.map((x) => <li key={x.id}>{x.firstCorrect ? '✓' : '✗'} {x.question} — <b>{x.answer}</b>{x.tries > 1 ? ` (${x.tries})` : ''}</li>)}
                </ul>
              )
            })}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function QuizzesPage() {
  const { pick } = useI18n()
  const qc = useQueryClient()
  const { data: groups, error: gErr } = useQuery({ queryKey: ['hw-groups'], queryFn: () => fetchApi<GroupRow[]>('/api/assignments/groups') })
  const [groupId, setGroupId] = useState('')
  useEffect(() => { if (!groupId && groups?.length) setGroupId(groups[0].id) }, [groups, groupId])
  const key = ['group-quizzes', groupId]
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/groups/${groupId}/quizzes`), enabled: !!groupId })
  const [review, setReview] = useState<string | null>(null)
  const [paper, setPaper] = useState<Quiz | null>(null)
  const [analysis, setAnalysis] = useState<string | null>(null)
  const refresh = () => qc.invalidateQueries({ queryKey: key })
  const win = useMutation({
    mutationFn: (b: { blockId: string; open: boolean; closesAt?: string | null }) => fetchApi(`/api/groups/${groupId}/quizzes`, { method: 'PATCH', body: JSON.stringify(b) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); refresh() }, onError: (e: Error) => notify.error(e.message),
  })
  if (gErr) return <p className="text-sm text-slate-500">{L("You don't run quizzes.", 'مش عندك كويزات.')}</p>
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><ListChecks className="h-7 w-7 text-sky-600" /> {L('Quizzes & exams', 'الكويزات والامتحانات')}</h1>
        <Select value={groupId} onValueChange={setGroupId}>
          <SelectTrigger className="h-9 w-80"><SelectValue placeholder={L('Choose a group', 'اختار جروب')} /></SelectTrigger>
          <SelectContent>{(groups ?? []).map((g) => <SelectItem key={g.id} value={g.id}>{g.label} · {g.course} {g.level}</SelectItem>)}</SelectContent>
        </Select>
      </div>
      {!groupId ? null : isLoading || !data ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : !data.quizzes.length ? <p className="text-sm text-slate-500">{L("This group's curriculum has no quizzes. Choose another group above.", 'منهج الجروب ده مفيهوش كويزات. اختار جروب تاني من فوق.')}</p> : data.quizzes.map((q) => (
        <Card key={q.blockId}>
          <CardHeader className="pb-2">
            <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-base">
              <span>S{q.sessionNumber} · {pick(q.titleEn, q.titleAr) || (q.kind === 'FINAL' ? L('End-of-level exam', 'امتحان آخر المستوى') : L('Quiz', 'كويز'))} <span className={`ms-1 rounded-full border px-2 text-xs ${q.kind === 'FINAL' ? 'border-rose-200 bg-rose-50 text-rose-700' : 'border-sky-200 bg-sky-50 text-sky-700'}`}>{q.kind === 'FINAL' ? L('final → MCQ', 'نهائي ← درجة الاختيار من متعدد') : L('session → task', 'حصة ← درجة التاسكات')}</span></span>
              <span className="flex flex-wrap gap-2">
                {q.needsOpen && (q.open
                  ? <Button disabled={win.isPending} size="sm" variant="outline" className="gap-1" onClick={() => win.mutate({ blockId: q.blockId, open: false })}><Lock className="h-4 w-4" /> {L('Close', 'اقفل')}</Button>
                  : <Button size="sm" className="gap-1" disabled={!q.lessonOpen} title={q.lessonOpen ? '' : L('The lesson is not open yet', 'الدرس لسه ما اتفتحش')} onClick={() => win.mutate({ blockId: q.blockId, open: true })}><LockOpen className="h-4 w-4" /> {L('Open now', 'افتحه دلوقتي')}</Button>)}
                {q.allowPaper && <Button size="sm" variant="outline" className="gap-1" onClick={() => setPaper(q)}><FileUp className="h-4 w-4" /> {L('Paper exam', 'امتحان ورقي')}</Button>}
                <Button size="sm" variant="ghost" className="gap-1" onClick={() => setAnalysis(q.blockId)}><BarChart3 className="h-4 w-4" /> {L('Analysis', 'التحليل')}</Button>
              </span>
            </CardTitle>
            <p className="text-xs text-slate-500">{q.needsOpen ? (q.open ? L('Open — students can start', 'مفتوح — الطلبة يقدروا يبدأوا') : L('Closed — open it in class', 'مقفول — افتحه في الحصة')) : L('Opens with its lesson', 'بيتفتح مع درسه')} · {L('pass mark', 'درجة النجاح')} {q.passMark}%{q.toReview.length ? ` · ${q.toReview.length} ${L('to review', 'للمراجعة')}` : ''}</p>
          </CardHeader>
          <CardContent className="space-y-1 text-sm">
            {data.students.map((s) => {
              const r = q.results.find((x) => x.studentId === s.id)
              return (
                <div key={s.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-100 px-2 py-1">
                  <span>{s.name}</span>
                  <span className="flex items-center gap-2 text-xs">
                    {r?.inProgress && <span className="text-sky-700">{L('in progress', 'شغال')}</span>}
                    {r?.paper && <span className="text-slate-500">{L('paper', 'ورقي')}</span>}
                    {r?.reviewId && <Button size="sm" variant="outline" className="h-7 text-xs" onClick={() => setReview(r.reviewId)}>{L('review code', 'راجع الكود')}</Button>}
                    <span className={`font-semibold ${r?.result ? (r.result.percent >= q.passMark ? 'text-emerald-700' : 'text-amber-700') : 'text-slate-300'}`}>{r?.result ? `${r.result.score}/${r.result.max} (${r.result.percent}%)` : '—'}</span>
                    <span className="text-slate-400">{r?.tries ?? 0} {L('tries', 'محاولات')}</span>
                  </span>
                </div>
              )
            })}
          </CardContent>
        </Card>
      ))}
      {groupId && <Activities groupId={groupId} />}
      <Dialog open={!!review} onOpenChange={(o) => { if (!o) setReview(null) }}>
        <DialogContent className="max-h-[92vh] sm:max-w-3xl overflow-y-auto"><DialogHeader><DialogTitle>{L('Review', 'المراجعة')}</DialogTitle></DialogHeader>{review && <Review attemptId={review} onDone={() => { setReview(null); refresh() }} />}</DialogContent>
      </Dialog>
      <Dialog open={!!paper} onOpenChange={(o) => { if (!o) setPaper(null) }}>
        <DialogContent className="max-w-lg"><DialogHeader><DialogTitle>{L('Paper exam result', 'نتيجة الامتحان الورقي')}</DialogTitle></DialogHeader>{paper && data && <Paper groupId={groupId} quiz={paper} students={data.students} onDone={refresh} />}</DialogContent>
      </Dialog>
      <Dialog open={!!analysis} onOpenChange={(o) => { if (!o) setAnalysis(null) }}>
        <DialogContent className="sm:max-w-3xl"><DialogHeader><DialogTitle>{L('Question analysis', 'تحليل الأسئلة')}</DialogTitle></DialogHeader>{analysis && <Analysis groupId={groupId} blockId={analysis} />}</DialogContent>
      </Dialog>
    </div>
  )
}
