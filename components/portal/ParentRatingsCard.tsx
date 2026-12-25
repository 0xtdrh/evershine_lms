'use client'

import { CourseRatingAsk } from '@/components/ratings/CourseRatingAsk'
import { SessionRatingForm, type AskedQuestion } from './SessionRatingForm'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Star } from 'lucide-react'
import { ParentReferralCard } from './ParentReferralCard'
import { L } from '@/lib/i18n/client'

interface PendingSession { classSectionId: string; group: string; date: string; questions: AskedQuestion[] }
interface PendingSurvey { classSectionId: string; group: string; course: string | null; level: string | null; kind: 'MONTHLY' | 'LEVEL' }
interface Child { studentId: string; name: string; young: boolean; sessions: PendingSession[]; surveys: PendingSurvey[] }

export const FACES = [
  { v: 4, f: '😀', l: 'Great', ar: 'ممتاز' },
  { v: 3, f: '🙂', l: 'Good', ar: 'كويس' },
  { v: 2, f: '😐', l: 'OK', ar: 'عادي' },
  { v: 1, f: '🙁', l: 'Not good', ar: 'مش كويس' },
]
const fmt = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { weekday: 'short', day: '2-digit', month: 'short', timeZone: 'UTC' })

function Stars({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  return (
    <div className="flex gap-1">
      {[1, 2, 3, 4, 5].map((n) => (
        <button key={n} type="button" onClick={() => onChange(n)} aria-label={`${n} of 5`}>
          <Star className={`h-6 w-6 ${n <= value ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} />
        </button>
      ))}
    </div>
  )
}

function SurveyForm({ child, s, onDone }: { child: Child; s: PendingSurvey; onDone: () => void }) {
  const [r, setR] = useState({ sessionsRating: 0, teacherRating: 0, companyRating: 0 })
  const [comment, setComment] = useState('')
  const [recommend, setRecommend] = useState<number | null>(null)
  const [promoter, setPromoter] = useState(false)
  const send = useMutation({
    mutationFn: () => fetchApi('/api/ratings/parent', { method: 'POST', body: JSON.stringify({ type: 'survey', studentId: child.studentId, classSectionId: s.classSectionId, ...r, recommend, comment: comment || null }) }),
    onSuccess: () => {
      notify.success(L('Thank you for your rating!', 'شكراً على تقييمك!'))
      // Phase D: a parent who would recommend us (9–10) sees their referral code right away.
      if (recommend != null && recommend >= 9) setPromoter(true)
      else onDone()
    },
    onError: (e: Error) => notify.error(e.message),
  })
  if (promoter) {
    return (
      <div className="space-y-2">
        <p className="text-sm font-semibold text-emerald-700">{L('Thank you! 💚 Would you share TechNova with a friend?', 'شكراً! 💚 تحب ترشّح TechNova لصاحبك؟')}</p>
        <ParentReferralCard compact />
        <Button size="sm" variant="outline" onClick={onDone}>{L('Done', 'تم')}</Button>
      </div>
    )
  }
  const q: [keyof typeof r, string][] = [['sessionsRating', L('How were the sessions?', 'الحصص كانت عاملة إزاي؟')], ['teacherRating', L('How is the instructor?', 'المدرب عامل إزاي؟')], ['companyRating', L('How is TechNova overall?', 'TechNova عمومًا عاملة إزاي؟')]]
  return (
    <div className="space-y-2 rounded-lg border border-slate-200 p-3">
      <p className="text-sm font-semibold text-slate-800">
        {child.name.split(' ')[0]} · {s.course ?? s.group}{s.level ? ` · ${s.level}` : ''} — {s.kind === 'LEVEL' ? L('end of the level', 'آخر المستوى') : L('end of the month', 'آخر الشهر')}
      </p>
      {q.map(([k, label]) => (
        <div key={k} className="flex flex-wrap items-center justify-between gap-2 text-sm">
          <span>{label}</span>
          <Stars value={r[k]} onChange={(n) => setR({ ...r, [k]: n })} />
        </div>
      ))}
      {s.kind === 'LEVEL' && (
        <div className="space-y-1 text-sm">
          <span>{L('Would you recommend TechNova to a friend? (0 = not at all, 10 = definitely)', 'ترشّح TechNova لصاحبك؟ (0 = لأ خالص، 10 = أكيد)')}</span>
          <div className="flex flex-wrap gap-1">
            {Array.from({ length: 11 }, (_, n) => (
              <button key={n} type="button" onClick={() => setRecommend(n)} className={`h-8 w-8 rounded-md border text-xs font-semibold ${recommend === n ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-600 hover:bg-slate-50'}`}>{n}</button>
            ))}
          </div>
        </div>
      )}
      <textarea className="min-h-[56px] w-full rounded-md border border-slate-200 bg-white p-2 text-sm" maxLength={1000} placeholder={L('Anything you\'d like to tell us? (optional)', 'حابب تقولنا حاجة؟ (اختياري)')} value={comment} onChange={(e) => setComment(e.target.value)} />
      <div className="flex justify-end"><Button size="sm" disabled={!r.sessionsRating || !r.teacherRating || !r.companyRating || send.isPending} onClick={() => send.mutate()}>{L('Send', 'ابعت')}</Button></div>
    </div>
  )
}

/** Phase C: monthly / level survey, and session faces for young children. Hidden when there is nothing to answer. */
export function ParentRatingsCard() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['parent-ratings'], queryFn: () => fetchApi<{ children: Child[] }>('/api/ratings/parent') })
  const refresh = () => qc.invalidateQueries({ queryKey: ['parent-ratings'] })
  const face = useMutation({
    mutationFn: (p: { studentId: string; classSectionId: string; sessionDate: string; answers: Record<string, number>; comment: string | null }) => fetchApi('/api/ratings/parent', { method: 'POST', body: JSON.stringify({ type: 'session', ...p }) }),
    onSuccess: () => { notify.success(L('Thank you!', 'شكراً!')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const children = (data?.children ?? []).filter((c) => c.sessions.length || c.surveys.length)
  // final test X14 (family with several children): the rating forms were stacked on top and pushed the children far down.
  // Now one line with the count; the forms open when asked (open by itself when there is only one).
  const waiting = children.reduce((n, c) => n + c.sessions.length + c.surveys.length, 0)
  const [open, setOpen] = useState(false)
  if (!children.length) return <CourseRatingAsk />
  const shown = open || waiting <= 1
  return (<>
    <CourseRatingAsk />
    <Card className="border-amber-200">
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><Star className="h-5 w-5 fill-amber-400 text-amber-400" /> {L('Your opinion', 'رأيك')}
          {waiting > 1 && <button type="button" onClick={() => setOpen(!open)} className="ms-auto rounded-full border border-amber-300 bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-800">{open ? L('Hide', 'اخفي') : `${waiting} ${L('waiting — rate now', 'مستنيين — قيّم دلوقتي')}`}</button>}
        </CardTitle>
        <CardDescription>{L('A few taps help us improve. Only the management sees names.', 'كام ضغطة بتساعدنا نتحسن. الإدارة بس اللي بتشوف الأسامي.')}</CardDescription>
      </CardHeader>
      {shown && <CardContent className="space-y-3">
        {children.map((c) => (
          <div key={c.studentId} className="space-y-3">
            {c.sessions.map((s) => (
              <div key={`${s.classSectionId}|${s.date}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
                <span>{L(`How was ${c.name.split(' ')[0]}'s session on ${fmt(s.date)} (${s.group})?`, `إيه رأيك في حصة ${c.name.split(' ')[0]} يوم ${fmt(s.date)} (${s.group})؟`)}</span>
                <SessionRatingForm questions={s.questions} mode="FACES" busy={face.isPending} onSend={(answers, comment) => face.mutate({ studentId: c.studentId, classSectionId: s.classSectionId, sessionDate: s.date, answers, comment })} />
              </div>
            ))}
            {c.surveys.map((s) => <SurveyForm key={s.classSectionId} child={c} s={s} onDone={refresh} />)}
          </div>
        ))}
      </CardContent>}
    </Card>
  </>)
}
