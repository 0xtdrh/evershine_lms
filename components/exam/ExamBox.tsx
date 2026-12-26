'use client'
/** S2771: the exam on the child's lecture page — before (rules + start), during (a clock that stays in sight), after (his mark). */
import { useEffect, useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Timer } from 'lucide-react'

export interface Exam { state: 'NOT_STARTED' | 'RUNNING' | 'OVER'; minutes: number; parts: number; now: string; deadlineAt: string | null; endedBy: string | null; score: number | null; maxScore: number | null; percent: number | null }

export function ExamBox({ exam, sessionId, groupId, onChange }: { exam: Exam; sessionId: string; groupId: string; onChange: () => void }) {
  const act = useMutation({ mutationFn: (action: 'START' | 'END') => fetchApi('/api/lessons/exam', { method: 'POST', body: JSON.stringify({ sessionId, groupId, action }) }), onSuccess: onChange, onError: (e: Error) => { notify.error(e.message); onChange() } })
  // the clock follows the server, not the device's own (a wrong date on a tablet changes nothing)
  const [left, setLeft] = useState<number | null>(null)
  useEffect(() => {
    if (exam.state !== 'RUNNING' || !exam.deadlineAt) return
    const end = Date.now() + (new Date(exam.deadlineAt).getTime() - new Date(exam.now).getTime())
    let told = false
    const tick = () => { const s = Math.max(0, Math.round((end - Date.now()) / 1000)); setLeft(s); if (!s && !told) { told = true; setTimeout(onChange, 6000) } }
    tick()
    const t = setInterval(tick, 1000)
    return () => clearInterval(t)
  }, [exam.state, exam.deadlineAt, exam.now]) // eslint-disable-line react-hooks/exhaustive-deps

  if (exam.state === 'NOT_STARTED') return (
    <section className="space-y-3 rounded-2xl border border-indigo-200 bg-indigo-50/50 p-5" data-testid="exam-start">
      <h2 className="text-lg font-bold text-indigo-900">{L('This lesson is an exam', 'الدرس ده امتحان')}</h2>
      <ul className="list-disc space-y-1 ps-5 text-sm text-slate-700">
        <li>{L(`Time: ${exam.minutes} minutes. The clock starts when you press «start» and does not stop.`, `الوقت: ${exam.minutes} دقيقة. الساعة بتبدأ أول ما تدوس «ابدأ» ومابتقفش.`)}</li>
        <li>{L('One try, and one answer for each question.', 'محاولة واحدة، وإجابة واحدة لكل سؤال.')}</li>
        <li>{L('You see your mark at the end.', 'هتشوف درجتك في الآخر.')}</li>
      </ul>
      <Button size="lg" className="min-h-12 w-full sm:w-auto" disabled={act.isPending || !exam.parts} onClick={async () => { if (await ask(L('Ready? The clock starts now.', 'جاهز؟ الساعة هتبدأ دلوقتي.'))) act.mutate('START') }}>{L('Start the exam', 'ابدأ الامتحان')}</Button>
      {!exam.parts && <p className="text-sm text-slate-500">{L('The exam is not ready yet.', 'الامتحان لسه مش جاهز.')}</p>}
    </section>
  )
  if (exam.state === 'RUNNING') return (
    <section className="sticky top-2 z-20 flex items-center justify-between gap-3 rounded-2xl border border-indigo-200 bg-white p-3 shadow-md" data-testid="exam-clock">
      <span className={`flex items-center gap-2 text-lg font-bold tabular-nums ${left != null && left < 60 ? 'text-rose-700' : 'text-indigo-800'}`} role="timer" dir="ltr"><Timer className="h-5 w-5" aria-hidden />{left == null ? '…' : `${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`}</span>
      <Button className="min-h-11" disabled={act.isPending} onClick={async () => { if (await ask(L('Hand in the exam? You cannot come back to it.', 'تسلّم الامتحان؟ مش هتعرف ترجعله.'))) act.mutate('END') }}>{L('Hand in', 'سلّم')}</Button>
    </section>
  )
  return (
    <section className="space-y-1 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-5 text-center" data-testid="exam-over">
      <p className="font-semibold text-emerald-800">{exam.endedBy === 'TIME' ? L('Time is up — your exam was handed in.', 'الوقت خلص، وامتحانك اتسلّم.') : L('You handed in the exam.', 'سلّمت الامتحان.')}</p>
      {exam.percent != null ? <p className="text-3xl font-bold text-emerald-800">{exam.percent}% <span className="text-base font-normal text-slate-600">({exam.score} / {exam.maxScore})</span></p> : <p className="text-sm text-slate-600">{L('Your instructor will tell you the mark.', 'المدرب هيقولك الدرجة.')}</p>}
    </section>
  )
}
