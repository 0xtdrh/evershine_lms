'use client'
/** S2772: the team's side — each course half-way and at the end, and good words for the course page. */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'

interface Row { id: string; studentId: string; child: string; course: string; stage: string; stars: number; comment: string | null; complaintId: string | null; publicState: string | null; familyOk: boolean | null; publicText: string | null; canAsk: boolean }
interface Board { canShow: boolean; levels: { id: string; name: string; n: number; half: number | null; end: number | null; low: number }[]; rows: Row[] }

export function CourseRatingsPanel({ days }: { days: string }) {
  const { data } = useQuery({ queryKey: ['course-ratings', days], queryFn: () => fetchApi<Board>(`/api/course-ratings?days=${days}`) })
  if (!data) return null
  return (
    <section id="courses" className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-sm">
      <h2 className="text-base font-semibold text-slate-900">{L('Course ratings', 'تقييم الكورسات')}</h2>
      {!data.rows.length && <p className="text-slate-500">{L('Nobody rated a course yet. Families are asked half-way, and at the end of recorded courses.', 'لسه محدش قيّم كورس. بنسأل الأهالي في نص الكورس، وفي آخر الكورسات المسجّلة.')}</p>}
      {data.levels.map((l) => <p key={l.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 py-2 last:border-0"><span className="font-medium text-slate-800">{l.name}</span><span className="text-slate-600">{L('half-way', 'النص')} {l.half ?? '—'} · {L('end', 'الآخر')} {l.end ?? '—'} · {L('ratings', 'تقييمات')} {l.n}{l.low > 0 && <b className="text-rose-700"> · {L('low', 'قليلة')} {l.low}</b>}</span></p>)}
      <div className="space-y-2">{data.rows.filter((r) => r.comment || r.stars <= 2).slice(0, 30).map((r) => <Words key={r.id} r={r} canShow={data.canShow} />)}</div>
    </section>
  )
}

function Words({ r, canShow }: { r: Row; canShow: boolean }) {
  const qc = useQueryClient()
  const [edit, setEdit] = useState(false), [text, setText] = useState(r.comment ?? '')
  const act = useMutation({ mutationFn: (b: object) => fetchApi(`/api/course-ratings/${r.id}`, { method: 'POST', body: JSON.stringify(b) }), onSuccess: () => { setEdit(false); notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['course-ratings'] }) }, onError: (e: Error) => notify.error(e.message) })
  const state = r.publicState === 'SHOWN' ? L('On the course page', 'معروض في صفحة الكورس') : r.publicState === 'HIDDEN' ? L('Not shown', 'مش معروض') : r.publicState === 'ASKED' ? (r.familyOk ? L('The family agreed', 'الأهل وافقوا') : L('Waiting for the family', 'مستنيين رد الأهل')) : null
  return (
    <div className="space-y-2 rounded-xl border border-slate-100 p-3">
      <p className="text-xs text-slate-500">{'★'.repeat(r.stars)} · <Link className="text-indigo-700 underline" href={`/dashboard/students/${r.studentId}`}>{r.child}</Link> · {r.course}{r.complaintId && <> · <Link className="text-rose-700 underline" href={`/dashboard/complaints?id=${r.complaintId}`}>{L('complaint opened', 'اتفتحت شكوى')}</Link></>}{state && ` · ${state}`}</p>
      {r.comment && <p className="text-slate-800">{r.comment}</p>}
      {canShow && r.canAsk && !edit && <Button size="sm" variant="outline" className="min-h-11" onClick={() => setEdit(true)}>{L('Show it on the course page', 'اعرضه في صفحة الكورس')}</Button>}
      {edit && <><Textarea rows={2} maxLength={400} value={text} onChange={(e) => setText(e.target.value)} aria-label={L('The words people read', 'الكلام اللي الناس هتقراه')} /><p className="text-xs text-slate-500">{L('No names. The family is asked first.', 'من غير أسماء. وهنسأل الأهل الأول.')}</p><Button size="sm" className="min-h-11" disabled={act.isPending} onClick={() => act.mutate({ action: 'ASK', text })}>{L('Ask the family', 'اسأل الأهل')}</Button></>}
      {canShow && r.familyOk && r.publicState !== 'SHOWN' && <Button size="sm" className="min-h-11" disabled={act.isPending} onClick={() => act.mutate({ action: 'SHOW' })}>{L('Put it on the page', 'حطّه في الصفحة')}</Button>}
      {canShow && r.publicState === 'SHOWN' && <Button size="sm" variant="outline" className="min-h-11" disabled={act.isPending} onClick={() => act.mutate({ action: 'HIDE' })}>{L('Take it off', 'شيله')}</Button>}
    </div>
  )
}
