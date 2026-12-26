'use client'
/** S2769: the questions children asked under their lessons — answer, keep as a fixed answer, what is asked most, the settings. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { MessageCircleQuestion } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { KeyNumbers } from '@/components/ui/key-numbers'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { answerTeam, type AskSettings } from '@/lib/ask/rules'

interface Row { id: string; body: string; session: number; sessionId: string; group: string; child: string; at: string; dueAt: string; late: boolean; status: string; answer: string | null; helped: boolean | null; fixedFor: string | null; fixedBody: string | null; to: string | null; by: string | null }
interface Board { numbers: { asked: number; open: number; late: number; hours: number | null; inTime: number | null; helped: number | null }; canFixAll: boolean; canSet: boolean; most: { level: string; session: number; sessionId: string; n: number; children: number }[]; rows: Row[]; settings?: AskSettings; people?: { id: string; name: string }[] }
const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })
const card = 'rounded-2xl border border-slate-200 bg-white p-4 text-sm'
const TABS = [['open', 'Waiting', 'مستنية رد'], ['done', 'Answered', 'اترد عليها'], ['most', 'Asked most', 'الأكتر تكرار'], ['settings', 'Settings', 'الإعدادات']] as const

export default function LessonQuestionsPage() {
  useI18n()
  const [urlTab, setTab] = useUrlTab()
  const tab = TABS.some((t) => t[0] === urlTab) ? urlTab! : 'open'
  const qc = useQueryClient()
  const { data, isLoading, error } = useQuery({ queryKey: ['lesson-questions', tab === 'done' ? 'DONE' : 'OPEN'], queryFn: () => fetchApi<Board>(`/api/lesson-questions?tab=${tab === 'done' ? 'DONE' : 'OPEN'}`) })
  const refresh = () => qc.invalidateQueries({ queryKey: ['lesson-questions'] })
  if (isLoading) return <PageSkeleton />
  if (error || !data) return <p className="p-6 text-sm text-slate-600">{(error as Error)?.message}</p>
  const n = data.numbers
  return (
    <PageFrame>
      <PageHeader icon={MessageCircleQuestion} title={L('Student Questions', 'أسئلة الطلاب')} help={L('What children asked under their lessons («ask the engineer»). Keep a good answer as a fixed one, and the next child finds it at once.', 'اللي الأطفال سألوه تحت الدروس («اسأل المهندس»). خلّي الإجابة الحلوة ثابتة، فالطفل الجاي يلاقيها على طول.')} />
      <KeyNumbers items={[
        { key: 'open', label: L('Waiting', 'مستنية رد'), value: n.open, tone: n.open ? 'wait' : undefined },
        { key: 'late', label: L('Late', 'متأخرة'), value: n.late, tone: n.late ? 'bad' : undefined },
        { key: 'hours', label: L('Hours to an answer', 'ساعات لحد الرد'), value: n.hours ?? '—' },
        { key: 'helped', label: L('«I understood»', 'قالوا «فهمت»'), value: n.helped == null ? '—' : `${n.helped}%` },
      ]} />
      <div className="flex gap-2 overflow-x-auto pb-1" role="tablist">
        {TABS.filter((t) => t[0] !== 'settings' || data.canSet).map(([k, en, ar]) => <Button key={k} role="tab" aria-selected={tab === k} variant={tab === k ? 'default' : 'outline'} className="min-h-11 shrink-0" onClick={() => setTab(k)}>{L(en, ar)}</Button>)}
      </div>
      {tab === 'most' ? (
        <div className={card}>
          {!data.most.length && <p className="text-slate-500">{L('No lesson was asked about twice in the last 30 days.', 'مفيش حصة اتسأل فيها مرتين في آخر 30 يوم.')}</p>}
          {data.most.map((m) => <Link key={m.sessionId} href={`/dashboard/curriculum/session/${m.sessionId}`} className="flex min-h-11 items-center justify-between gap-3 border-b border-slate-100 py-2 last:border-0"><span className="font-medium text-indigo-700">{m.level} · {L('session', 'حصة')} {m.session}</span><span className="text-slate-600">{L(`${m.children} children · ${m.n} questions`, `أطفال: ${m.children} · أسئلة: ${m.n}`)}</span></Link>)}
        </div>
      ) : tab === 'settings' && data.settings ? <Settings key="s" value={data.settings} people={data.people ?? []} onSaved={refresh} /> : (
        <div className="space-y-3">
          {!data.rows.length && <p className={`${card} text-slate-500`}>{tab === 'open' ? L('No question is waiting. Well done!', 'مفيش سؤال مستني. برافو!') : L('Nothing in the last 30 days.', 'مفيش حاجة في آخر 30 يوم.')}</p>}
          {data.rows.map((r) => <Question key={r.id} r={r} canFixAll={data.canFixAll} onSaved={refresh} />)}
        </div>
      )}
    </PageFrame>
  )
}

function Question({ r, canFixAll, onSaved }: { r: Row; canFixAll: boolean; onSaved: () => void }) {
  const [open, setOpen] = useState(r.status === 'OPEN'), [answer, setAnswer] = useState(r.answer ?? '')
  const [fix, setFix] = useState<string>(r.fixedFor ?? ''), [body, setBody] = useState(r.fixedBody ?? r.body)
  const save = useMutation({ mutationFn: (b: object) => fetchApi(`/api/lesson-questions/${r.id}`, { method: 'POST', body: JSON.stringify(b) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  return (
    <article className={`${card} space-y-2 ${r.late ? 'border-rose-300' : ''}`}>
      <p className="text-xs text-slate-500">{r.child} · {r.group} · <Link className="text-indigo-700 underline" href={`/dashboard/curriculum/session/${r.sessionId}`}>{L('session', 'حصة')} {r.session}</Link> · {when(r.at)}{r.to && ` · ${L('to', 'لـ')} ${r.to}`}</p>
      <p className="text-base font-medium text-slate-900">{r.body}</p>
      {r.status === 'OPEN' && <p className={`text-xs ${r.late ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{r.late ? L('Late — was due', 'متأخر — كان ميعاده') : L('Answer by', 'الرد لحد')} {when(r.dueAt)}</p>}
      {r.status === 'CLOSED' && <p className="text-xs text-slate-500">{L('Closed: not about the lesson', 'اتقفل: مش عن الدرس')}{r.by && ` · ${r.by}`}</p>}
      {r.answer && !open && <p className="whitespace-pre-line rounded-xl bg-emerald-50 p-3 text-emerald-900">{r.answer}<span className="mt-1 block text-xs text-slate-600">{r.by}{r.helped != null && ` · ${r.helped ? L('he understood', 'فهم') : L('he did not understand yet', 'لسه مافهمش')}`}{r.fixedFor && ` · ${r.fixedFor === 'ALL' ? L('fixed for everyone', 'ثابتة للكل') : L('fixed for the group', 'ثابتة للجروب')}`}</span></p>}
      {open ? (
        <div className="space-y-2">
          <Textarea rows={3} maxLength={2000} value={answer} onChange={(e) => setAnswer(e.target.value)} placeholder={L('Your answer, in simple words', 'إجابتك، بكلام بسيط')} aria-label={L('Answer', 'الإجابة')} />
          <label className="flex flex-wrap items-center gap-2">{L('Keep as a fixed answer', 'خلّيها إجابة ثابتة')}
            <select className="h-11 rounded-lg border border-slate-300 bg-white px-2" value={fix} onChange={(e) => setFix(e.target.value)}><option value="">{L('No', 'لأ')}</option><option value="GROUP">{L('For this group', 'للجروب ده')}</option>{canFixAll && <option value="ALL">{L('For everyone in this lesson', 'لكل اللي بياخدوا الحصة دي')}</option>}</select>
          </label>
          {fix && <Textarea rows={2} maxLength={600} value={body} onChange={(e) => setBody(e.target.value)} aria-label={L('The question as others read it (no names)', 'السؤال زي ما غيره هيقراه (من غير أسماء)')} />}
          <div className="flex flex-wrap gap-2">
            <Button className="min-h-11" disabled={save.isPending || answer.trim().length < 2} onClick={() => save.mutate({ answer, fixedFor: fix || null, ...(fix ? { fixedBody: body } : {}) })}>{r.status === 'OPEN' ? L('Send the answer', 'ابعت الرد') : L('Save', 'احفظ')}</Button>
            {r.status === 'OPEN' && <Button variant="outline" className="min-h-11" disabled={save.isPending} onClick={() => save.mutate({ close: true })}>{L('Not about the lesson', 'مش عن الدرس')}</Button>}
          </div>
        </div>
      ) : r.status === 'ANSWERED' && <Button variant="ghost" size="sm" className="min-h-9" onClick={() => setOpen(true)}>{L('Change / keep as fixed', 'عدّل / خلّيها ثابتة')}</Button>}
    </article>
  )
}

function Settings({ value, people, onSaved }: { value: AskSettings; people: { id: string; name: string }[]; onSaved: () => void }) {
  const [s, setS] = useState(value), team = answerTeam(s)
  const save = useMutation({ mutationFn: () => fetchApi('/api/lesson-questions', { method: 'PUT', body: JSON.stringify(s) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() }, onError: (e: Error) => notify.error(e.message) })
  const num = (k: 'replyHours' | 'perDay' | 'repeatAt', label: string, min: number, max: number) => <label className="flex items-center justify-between gap-3">{label}<Input type="number" min={min} max={max} className="h-11 w-24" value={s[k]} onChange={(e) => setS({ ...s, [k]: Number(e.target.value) })} /></label>
  return (
    <div className={`${card} max-w-xl space-y-3`}>
      <label className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={s.on} onChange={(e) => setS({ ...s, on: e.target.checked })} />{L('Children may ask under their lessons', 'الأطفال يقدروا يسألوا تحت الدروس')}</label>
      {num('replyHours', L('Answer within (hours)', 'الرد خلال (ساعة)'), 1, 168)}
      {num('perDay', L('Questions a child may ask in a day', 'كام سؤال للطفل في اليوم'), 1, 30)}
      {num('repeatAt', L('Tell the curriculum team when this many children ask in one lesson', 'بلّغ فريق المنهج لما العدد ده يسأل في حصة واحدة'), 2, 50)}
      <fieldset className="space-y-1 rounded-xl border border-slate-200 p-3">
        <legend className="px-1 font-medium">{L('The team that answers in recorded courses', 'فريق الرد في الكورسات المسجّلة')}</legend>
        <p className="text-xs text-slate-500">{team.length ? L('Each new question goes to the one with the fewest waiting.', 'كل سؤال جديد بيروح للي عنده أقل أسئلة مستنية.') : L('Nobody chosen: the question goes to an instructor who can teach the course, and to the managers if there is none.', 'محدش متحدد: السؤال بيروح لمدرب يقدر يدرّس الكورس، ولو مفيش يروح للإدارة.')}</p>
        <div className="max-h-60 overflow-y-auto">{people.map((p) => <label key={p.id} className="flex min-h-11 items-center gap-2"><input type="checkbox" className="h-5 w-5" checked={team.includes(p.id)} onChange={(e) => setS({ ...s, recordedAssigneeId: null, recordedTeam: e.target.checked ? [...team, p.id] : team.filter((x) => x !== p.id) })} />{p.name}</label>)}</div>
      </fieldset>
      <Button className="min-h-11" disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
    </div>
  )
}
