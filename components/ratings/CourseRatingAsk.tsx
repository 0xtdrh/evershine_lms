'use client'
/** S2772: «how is the course so far?» (half-way / at the end) and «may we show your words?». Parents see it in the ratings sheet, older students on their home. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Star } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface Due { classSectionId: string; stage: 'HALF' | 'END'; course: string; level: string }
interface Child { studentId: string; name: string; due: Due[]; asked: { id: string; stars: number; publicText: string }[] }
const box = 'space-y-2 rounded-2xl border border-slate-200 bg-white p-4 text-sm'

export function CourseRatingAsk({ self }: { self?: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['course-ratings-mine'], queryFn: () => fetchApi<{ children: Child[] }>('/api/course-ratings/mine'), retry: false })
  const done = () => { void qc.invalidateQueries({ queryKey: ['course-ratings-mine'] }); void qc.invalidateQueries({ queryKey: ['parent-home'] }) }
  const answer = useMutation({ mutationFn: (b: { studentId: string; id: string; ok: boolean }) => fetchApi('/api/course-ratings/mine', { method: 'PATCH', body: JSON.stringify(b) }), onSuccess: () => { notify.success(L('Thank you!', 'شكرًا!')); done() }, onError: (e: Error) => notify.error(e.message) })
  if (!data?.children.length) return null
  return (
    <div className="space-y-3" data-testid="course-rating">
      {data.children.flatMap((c) => [
        ...c.due.map((d) => <Rate key={`${c.studentId}${d.classSectionId}`} c={c} d={d} self={self} onDone={done} />),
        ...c.asked.map((a) => (
          <div key={a.id} className={box}>
            <p className="font-semibold text-slate-900">{L('May we show your words on the course page?', 'تسمح نعرض كلامك في صفحة الكورس؟')}</p>
            <p className="rounded-xl bg-slate-50 p-3 text-slate-700">«{a.publicText}»</p>
            <p className="text-xs text-slate-500">{L('Without your name or your child’s name.', 'من غير اسمك ولا اسم ابنك.')}</p>
            <div className="flex gap-2">
              <Button className="min-h-11" disabled={answer.isPending} onClick={() => answer.mutate({ studentId: c.studentId, id: a.id, ok: true })}>{L('Yes, show it', 'أيوه، اعرضوه')}</Button>
              <Button variant="outline" className="min-h-11" disabled={answer.isPending} onClick={() => answer.mutate({ studentId: c.studentId, id: a.id, ok: false })}>{L('No, thanks', 'لأ، شكرًا')}</Button>
            </div>
          </div>
        )),
      ])}
    </div>
  )
}

function Rate({ c, d, self, onDone }: { c: Child; d: Due; self?: boolean; onDone: () => void }) {
  const [stars, setStars] = useState(0), [comment, setComment] = useState('')
  const send = useMutation({ mutationFn: () => fetchApi('/api/course-ratings/mine', { method: 'POST', body: JSON.stringify({ studentId: c.studentId, classSectionId: d.classSectionId, stars, comment: comment || null }) }), onSuccess: () => { notify.success(L('Thank you!', 'شكرًا!')); onDone() }, onError: (e: Error) => notify.error(e.message) })
  return (
    <div className={box}>
      <p className="font-semibold text-slate-900">{d.stage === 'HALF' ? L(`Half-way: how is the course${self ? '' : ` for ${c.name}`}?`, `وصلنا للنص: الكورس عامل إيه${self ? '' : ` مع ${c.name}`}؟`) : L(`The course is finished. How was it${self ? '' : ` for ${c.name}`}?`, `الكورس خلص. كان عامل إيه${self ? '' : ` مع ${c.name}`}؟`)}</p>
      <p className="text-xs text-slate-500">{d.course} — {d.level}</p>
      <div className="flex gap-1">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" className="flex h-11 w-11 items-center justify-center" onClick={() => setStars(n)} aria-label={L(`${n} of 5`, `${n} من 5`)} aria-pressed={n === stars}><Star className={`h-7 w-7 ${n <= stars ? 'fill-amber-400 text-amber-400' : 'text-slate-300'}`} aria-hidden /></button>)}</div>
      {stars > 0 && <>
        <Textarea rows={2} maxLength={600} value={comment} onChange={(e) => setComment(e.target.value)} placeholder={stars <= 2 ? L('What went wrong? We will call you.', 'إيه اللي مش عاجبك؟ هنكلمك.') : L('What did you like most? (optional)', 'أكتر حاجة عجبتك؟ (اختياري)')} aria-label={L('Your words', 'كلامك')} />
        <Button className="min-h-11" disabled={send.isPending} onClick={() => send.mutate()}>{L('Send', 'ابعت')}</Button>
      </>}
    </div>
  )
}
