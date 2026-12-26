'use client'

/**
 * LMS L2: one open lesson for a student. Student view only, the student's name as a watermark, no right-click /
 * copy / print, a tick per item. Kid mode (young students): one item per screen, big buttons, read-aloud for text.
 */

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { useParams, useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { BlockView, Markdown, type Block } from '@/components/curriculum/BlockView'
import { AssignmentWork } from '@/components/assignments/AssignmentWork'
import { AskEngineer } from '@/components/ask/AskEngineer'
import { ExamBox, type Exam } from '@/components/exam/ExamBox'
import { FeeLockCard } from '@/components/lessons/FeeLockCard'
import { Button } from '@/components/ui/button'
import { ArrowLeft, ArrowRight, Check, Loader2, MessageSquareText, PartyPopper, Volume2 } from 'lucide-react'

interface Lesson {
  group: { id: string; label: string; courseName: string; levelName: string }
  session: { id: string; number: number; titleEn: string; titleAr: string; missionEn?: string | null; missionAr?: string | null; objectivesEn: string | null; objectivesAr: string | null; materialsEn: string | null; materialsAr: string | null; durationMin: number | null }
  blocks: Block[]; done: string[]; notes: { id: string; body: string; url: string | null }[]
  prevId: string | null; nextId: string | null; watermark: string | null; kidMode: boolean
  /** S2748 */ missed?: { title: string; titleEn: string; icon: string; student: string; steps: string; code: string; blockIds: string[] }[] | null
  /** S2771 */ workKind?: 'EXPLAIN' | 'HOMEWORK' | 'EXAM'; exam?: Exam | null
  /** S102 */ display?: { mode: 'SCROLL' | 'STEPS' | 'PAGES'; stepGate: boolean; groups: string[][] }
}

const stop = (e: React.SyntheticEvent) => e.preventDefault()

function speak(text: string, lang: string) {
  try {
    window.speechSynthesis.cancel()
    const u = new SpeechSynthesisUtterance(text.replace(/[#*_`>[\]()-]/g, ' '))
    u.lang = lang === 'ar' ? 'ar-EG' : 'en-US'
    u.rate = 0.9
    window.speechSynthesis.speak(u)
  } catch { /* not supported */ }
}

export default function LessonPage() {
  const { sessionId } = useParams<{ sessionId: string }>()
  const groupId = useSearchParams().get('g') ?? ''
  const { t, pick, dir, locale } = useI18n()
  const qc = useQueryClient()
  const [step, setStep] = useState(0)
  const [showAll, setShowAll] = useState(false)
  const [onlyMissed, setOnlyMissed] = useState(false)
  const key = ['lesson', sessionId, groupId]
  // S75: an interactive video ticks itself when its questions are done → refresh the ticks
  useEffect(() => { const f = () => qc.invalidateQueries({ queryKey: key }); window.addEventListener('tn-lesson-progress', f); return () => window.removeEventListener('tn-lesson-progress', f) })
  const { data, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Lesson>(`/api/lessons/${sessionId}?g=${groupId}`), enabled: !!groupId })
  useEffect(() => { setStep(0) }, [sessionId])
  useEffect(() => () => { try { window.speechSynthesis.cancel() } catch { /* ignore */ } }, [])
  useEffect(() => {
    // save / print / copy shortcuts are switched off on lesson pages (content protection)
    const onKey = (e: KeyboardEvent) => { if ((e.ctrlKey || e.metaKey) && ['s', 'p', 'c', 'u'].includes(e.key.toLowerCase())) e.preventDefault() }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const tick = useMutation({
    mutationFn: (b: { blockId: string; done: boolean }) => fetchApi('/api/lessons/progress', { method: 'POST', body: JSON.stringify({ groupId, ...b }) }),
    onMutate: (b) => qc.setQueryData<Lesson>(key, (old) => old && { ...old, done: b.done ? [...old.done, b.blockId] : old.done.filter((x) => x !== b.blockId) }),
    onError: (e: Error) => { notify.error(e.message); qc.invalidateQueries({ queryKey: key }) },
    onSettled: () => qc.invalidateQueries({ queryKey: ['my-lessons'] }),
  })

  if (isLoading) return <Loader2 className="h-5 w-5 animate-spin text-slate-400" />
  if (error || !data) return <div className="space-y-3" dir={dir}>{error instanceof ApiError && error.code === 'FEES_UNPAID' ? <FeeLockCard /> : <p className="text-sm text-slate-500">{(error as Error)?.message ?? t('common.error')}</p>}<Link href="/dashboard/learning?tab=lessons" className="text-sm text-indigo-600">{t('les.back')}</Link></div>

  const s = data.session
  const kid = data.kidMode
  const allDone = data.blocks.length > 0 && data.blocks.every((b) => data.done.includes(b.id))
  // S102 (owner 29/11): one under the other / one at a time / pages (from the lesson, the group, or the age)
  const groups = data.display?.groups?.length ? data.display.groups : (kid ? data.blocks.map((b) => [b.id]) : [data.blocks.map((b) => b.id)])
  const missedIds = new Set((data.missed ?? []).flatMap((p) => p.blockIds)), onlyM = onlyMissed && data.blocks.some((b) => missedIds.has(b.id))
  const stepped = groups.length > 1 && !showAll && !onlyM
  const cur = Math.min(step, Math.max(0, groups.length - 1))
  const shown = stepped ? data.blocks.filter((b) => groups[cur].includes(b.id)) : onlyM ? data.blocks.filter((b) => missedIds.has(b.id)) : data.blocks
  // «Next» waits for the ticks on this screen (homework / quizzes are not ticked: they never block)
  const screenDone = shown.filter((b) => b.type !== 'ASSIGNMENT' && b.type !== 'QUIZ').every((b) => data.done.includes(b.id))
  const nextBlocked = !data.exam && !!data.display?.stepGate && !screenDone
  const textOf = (b: Block) => pick(b.data.textEn as string, b.data.textAr as string)

  return (
    <div
      className={`select-none space-y-5 print:hidden ${kid ? 'text-lg' : ''}`}
      dir={dir}
      onContextMenu={stop} onCopy={stop} onCut={stop} onDragStart={stop}
    >
      <div className="space-y-1">
        <Link href="/dashboard/learning?tab=lessons" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-700"><ArrowLeft className="h-3 w-3 rtl:rotate-180" /> {t('les.back')}</Link>
        <h1 className={`font-bold text-slate-900 ${kid ? 'text-3xl' : 'text-2xl'}`}>{pick(s.titleEn, s.titleAr) || t('cur.session', { n: s.number })}</h1>
        <p className="text-sm text-slate-500">{data.group.courseName} — {data.group.levelName} · {t('cur.session', { n: s.number })}{s.durationMin ? ` · ${L(`${s.durationMin} min`, `${s.durationMin} دقيقة`)}` : ''}</p>
      </div>

      {pick(s.missionEn ?? null, s.missionAr ?? null) && (
        <div className="rounded-2xl border border-amber-200 bg-gradient-to-l from-amber-50 to-white p-4" data-testid="lesson-mission">
          <p className="text-xs font-bold text-amber-700">🚀 {L('Today\'s mission', 'مهمة النهارده')}</p>
          <p className={`mt-1 whitespace-pre-line ${kid ? 'text-xl' : ''}`}>{pick(s.missionEn ?? null, s.missionAr ?? null)}</p>
        </div>
      )}
      {!kid && (pick(s.objectivesEn, s.objectivesAr) || pick(s.materialsEn, s.materialsAr)) && (
        <div className="grid gap-3 sm:grid-cols-2">
          {pick(s.objectivesEn, s.objectivesAr) && <div className="rounded-xl border border-indigo-100 bg-indigo-50/40 p-3"><p className="text-xs font-semibold uppercase text-indigo-700">{t('cur.objectives')}</p><Markdown text={pick(s.objectivesEn, s.objectivesAr)} /></div>}
          {pick(s.materialsEn, s.materialsAr) && <div className="rounded-xl border border-slate-200 p-3"><p className="text-xs font-semibold uppercase text-slate-500">{t('cur.materials')}</p><Markdown text={pick(s.materialsEn, s.materialsAr)} /></div>}
        </div>
      )}

      {!!data.missed?.length && (
        <div className="space-y-2 rounded-2xl border border-sky-200 bg-sky-50 p-4 text-sky-950" data-testid="lesson-missed">
          <p className="font-bold">👋 {L('You were away: this is what your group did', 'كنت غايب: ده اللي جروبك عمله')}</p>
          <ul className="space-y-1.5">{data.missed.map((p, i) => (
            <li key={i} className="rounded-xl bg-white p-2.5 text-sm text-slate-800">
              <p className="font-semibold">{p.icon} {pick(p.titleEn, p.title)}</p>
              {p.student && <p className="mt-0.5 whitespace-pre-line">{p.student}</p>}
              {p.steps && <p className="mt-0.5 whitespace-pre-line text-slate-600">{p.steps}</p>}
              {p.code && <pre dir="ltr" className="mt-1 max-h-60 overflow-auto rounded-lg bg-slate-900 p-2 text-xs text-white/90">{p.code}</pre>}
            </li>
          ))}</ul>
          {data.blocks.some((b) => missedIds.has(b.id)) && <Button variant={onlyM ? 'default' : 'outline'} className="min-h-11" onClick={() => setOnlyMissed(!onlyMissed)}>{onlyM ? L('Show the whole lesson', 'اعرض الدرس كله') : L('Show only what I missed', 'اعرض اللي فاتني بس')}</Button>}
        </div>
      )}
      {data.exam && <ExamBox exam={data.exam} sessionId={sessionId} groupId={groupId} onChange={() => { void qc.invalidateQueries({ queryKey: key }); void qc.invalidateQueries({ queryKey: ['my-lessons'] }) }} />}
      {data.workKind === 'HOMEWORK' && <p className="rounded-xl bg-violet-50 p-3 text-sm text-violet-900">📝 {L('This lesson is a homework: answer it by yourself.', 'الدرس ده واجب: حلّه بنفسك.')}</p>}

      {data.notes.map((n) => (
        <div key={n.id} className="flex gap-2 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">
          <MessageSquareText className="mt-0.5 h-4 w-4 shrink-0" />
          <div><p className="text-xs font-semibold">{t('les.groupNote')}</p><p className="whitespace-pre-wrap">{n.body}</p>{n.url && <a href={n.url} target="_blank" rel="noopener noreferrer" className="text-indigo-600 underline">{n.url}</a>}</div>
        </div>
      ))}

      <div className="space-y-3">
        {shown.map((b) => {
          const isDone = data.done.includes(b.id)
          // L3: homework is handed in (that marks it done), not ticked
          if (b.type === 'ASSIGNMENT') return <AssignmentWork key={b.id} groupId={groupId} blockId={b.id} />
          // L4: a quiz opens on its own page (timer, one try at a time)
          if (b.type === 'QUIZ') return (
            <div key={b.id} className="space-y-2 rounded-2xl border border-sky-100 bg-white p-4">
              <BlockView block={b} />
              <Button asChild size={kid ? 'lg' : 'sm'}><Link href={`/dashboard/my-quizzes/${b.id}?g=${groupId}`}>{t('qz.start')}</Link></Button>
            </div>
          )
          return (
            <div key={b.id} className={`rounded-2xl border bg-white ${kid ? 'p-6' : 'p-4'} ${isDone ? 'border-emerald-200' : 'border-slate-200'}`}>
              <BlockView block={b} watermark={data.watermark} groupId={groupId} exam={!!data.exam} />
              {!data.exam && <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                {b.type === 'TEXT' && textOf(b) ? (
                  <Button variant="outline" size={kid ? 'lg' : 'sm'} className="gap-1" onClick={() => speak(textOf(b), locale)}><Volume2 className="h-4 w-4" /> {t('les.listen')}</Button>
                ) : <span />}
                {/* S75: an interactive video is done by answering its questions (never by a tick) */}
                {b.type === 'VIDEO' && b.data?.interactive ? (
                  <span className={`inline-flex items-center gap-1 text-xs font-semibold ${isDone ? 'text-emerald-700' : 'text-slate-500'}`}><Check className="h-4 w-4" /> {isDone ? t('les.done') : L('Done when you answer its questions', 'بتتعلّم «خلصت» لما تجاوب أسئلته')}</span>
                ) : b.type === 'HTML' && b.data?.doneButton !== false && !isDone ? (
                  // final test 14/12 (SC07): two «done» buttons — this one ticked the item without saving the score
                  <span className="text-xs text-slate-500">{L('Press «I finished» above when you are done', 'لما تخلص دوس «خلّصت» اللي فوق')}</span>
                ) : (
                <Button disabled={tick.isPending} size={kid ? 'lg' : 'sm'} variant={isDone ? 'outline' : 'default'} className={`gap-1 ${isDone ? 'border-emerald-300 text-emerald-700' : ''}`} onClick={() => tick.mutate({ blockId: b.id, done: !isDone })}>
                  <Check className="h-4 w-4" /> {isDone ? t('les.done') : t('les.markDone')}
                </Button>
                )}
              </div>}
            </div>
          )
        })}
        {!data.blocks.length && !data.exam && <p className="rounded-xl bg-sky-50 p-4 text-center text-sm text-sky-800">{L('The content of this lesson is coming soon.', 'محتوى الدرس ده جاي قريب.')}</p>}
      </div>

      {stepped && (
        <div className="space-y-2">
          <div className="h-1.5 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-indigo-500 transition-all" style={{ width: `${((cur + 1) / groups.length) * 100}%` }} /></div>
          <div className="flex items-center justify-between gap-3">
            <Button size={kid ? 'lg' : 'default'} variant="outline" disabled={cur === 0} onClick={() => setStep(cur - 1)} className="min-h-11 gap-1"><ArrowLeft className="h-5 w-5 rtl:rotate-180" /> {t('les.kidPrev')}</Button>
            <span className="text-sm text-slate-500">{cur + 1} / {groups.length}</span>
            <Button size={kid ? 'lg' : 'default'} disabled={cur >= groups.length - 1 || nextBlocked} onClick={() => { setStep(cur + 1); window.scrollTo({ top: 0, behavior: 'smooth' }) }} className="min-h-11 gap-1">{t('les.kidNext')} <ArrowRight className="h-5 w-5 rtl:rotate-180" /></Button>
          </div>
          {nextBlocked && cur < groups.length - 1 && <p className="text-center text-xs text-amber-700">{L('Tick «done» on what is here to go on.', 'علّم «خلصت» على اللي هنا علشان تكمّل.')}</p>}
        </div>
      )}
      {groups.length > 1 && !data.display?.stepGate && (
        <button type="button" className="text-xs font-medium text-indigo-600 underline" onClick={() => { setShowAll(!showAll); setStep(0) }}>{showAll ? L('One at a time', 'واحدة واحدة') : L('Show everything', 'اعرض الكل')}</button>
      )}

      {allDone && !data.exam && <p className="flex items-center gap-2 rounded-xl bg-emerald-50 p-3 font-semibold text-emerald-700"><PartyPopper className="h-5 w-5" /> {t('les.allDone')}</p>}

      {(!stepped || cur >= groups.length - 1) && data.exam?.state !== 'RUNNING' && <AskEngineer sessionId={sessionId} groupId={groupId} kid={kid} />}

      {/* S102: while moving page by page, the other lessons show only on the last page (owner 29/11 UX check) */}
      {(!stepped || cur >= groups.length - 1) && <div className="flex flex-wrap justify-between gap-2">
        {data.prevId ? <Button variant="outline" asChild><Link href={`/dashboard/my-lessons/${data.prevId}?g=${groupId}`}><ArrowLeft className="me-1 h-4 w-4 rtl:rotate-180" />{t('les.prev')}</Link></Button> : <span />}
        {data.nextId && <Button variant="outline" asChild><Link href={`/dashboard/my-lessons/${data.nextId}?g=${groupId}`}>{t('les.next')}<ArrowRight className="ms-1 h-4 w-4 rtl:rotate-180" /></Link></Button>}
      </div>}
    </div>
  )
}
