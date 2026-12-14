'use client'

/**
 * «جاهزين تبدأوا؟» on a queue's page: the best times (the children's days, a free room, a free instructor) → ask the
 * families → who confirmed. The desk writes the answer of a family that told us by phone (in the line below).
 */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, MessageCircleQuestion } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { StatusPill } from '@/components/ui/status-pill'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { compactSlots } from '@/lib/groups/slot-text'
import type { QueueDetail } from '@/lib/waiting/queues'
import type { TimesSuggestion } from '@/lib/waiting/polls'
import type { TimeSlot } from '@/lib/waiting/times-rules'

const API = '/api/waiting-list/queues/poll'
const field = 'h-11 rounded-lg border border-slate-200 bg-white px-2 text-sm'

export function usePollAction() {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ method, body }: { method: 'POST' | 'PATCH'; body: unknown; done: string }) => fetchApi(API, { method, body: JSON.stringify(body) }),
    onSuccess: async (_r, v) => { notify.success(v.done); await qc.invalidateQueries({ queryKey: ['waiting-queues'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
}

export function ReadyPanel({ q }: { q: QueueDetail }) {
  const { dir } = useI18n()
  const [asking, setAsking] = useState(false)
  const act = usePollAction()
  const text = (s: TimeSlot[]) => compactSlots(s, dayName, dir === 'rtl')
  const p = q.poll
  if (asking) return <AskForm q={q} onClose={() => setAsking(false)} />
  if (!p) return <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={() => setAsking(true)}><MessageCircleQuestion className="me-1 h-4 w-4" />{L('Ask them: ready to start?', 'اسألهم: جاهزين تبدأوا؟')}</Button>
  const enough = p.confirmed >= q.needed
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="ready-result">
      <div className="flex items-center justify-between gap-2">
        <h3 className="font-semibold">{L('Ready to start?', 'جاهزين تبدأوا؟')}</h3>
        <StatusPill tone={enough ? 'good' : 'wait'}>{L(`${p.confirmed} confirmed of ${q.needed}`, `${p.confirmed} أكدوا من ${q.needed}`)}</StatusPill>
      </div>
      <ul className="space-y-2">
        {p.options.map((o) => (
          <li key={o.id} className={`flex items-center justify-between gap-2 rounded-xl border px-3 py-2 text-sm ${o.id === p.bestId && p.confirmed > 0 ? 'border-emerald-300 bg-emerald-50' : 'border-slate-200'}`}>
            <span>{text(o.slots)}</span><strong>{p.counts[o.id]}</strong>
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">
        {L(`${p.answered} of ${q.children.length} answered`, `ردّ ${p.answered} من ${q.children.length}`)} · {p.ended ? L('the time to answer has ended', 'مدة الرد خلصت') : `${L('until', 'لحد')} ${new Date(p.until).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })}`}
      </p>
      <div className="flex flex-wrap gap-2">
        <Button variant="outline" size="sm" className="h-10" onClick={() => setAsking(true)}>{L('Ask about other times', 'اسأل عن مواعيد تانية')}</Button>
        <Button variant="ghost" size="sm" className="h-10" disabled={act.isPending} onClick={() => act.mutate({ method: 'PATCH', body: { pollId: p.id, close: true }, done: L('Closed', 'اتقفل') })}>{L('Close the question', 'اقفل السؤال')}</Button>
      </div>
    </section>
  )
}

function AskForm({ q, onClose }: { q: QueueDetail; onClose: () => void }) {
  const { dir } = useI18n()
  const act = usePollAction()
  const best = useQuery({ queryKey: ['waiting-times', q.key], queryFn: () => fetchApi<TimesSuggestion>(`${API}?key=${q.key}`), staleTime: 0 })
  const [off, setOff] = useState<number[]>([])
  const [own, setOwn] = useState<TimeSlot[]>([])
  const [day, setDay] = useState('6')
  const [time, setTime] = useState('17:00')
  const text = (s: TimeSlot[]) => compactSlots(s, dayName, dir === 'rtl')
  if (!best.data) return <p className="rounded-2xl border border-slate-200 bg-white p-4 text-sm text-slate-600">{best.isError ? (best.error as Error).message : L('Looking for the best times…', 'بندوّر على أحسن مواعيد…')}</p>
  const d = best.data
  const options = [...d.best.filter((_, i) => !off.includes(i)).map((b) => b.slots), ...(own.length ? [own] : [])]
  return (
    <section className="space-y-3 rounded-2xl border border-sky-300 bg-white p-4" data-testid="ask-form">
      <div>
        <h3 className="font-semibold">{L('Which times do we ask about?', 'نسألهم عن أنهي مواعيد؟')}</h3>
        <p className="text-xs text-slate-500">{d.known ? L(`We know the times of ${d.known} of ${d.waiting}`, `عارفين مواعيد ${arCount(d.known, AR_NOUN.child)} من ${d.waiting}`) : L('No family told us its times yet', 'لسه مفيش عيلة قالت مواعيدها')}</p>
      </div>
      {d.best.map((b, i) => (
        <label key={i} className="flex cursor-pointer items-start gap-3 rounded-xl border border-slate-200 p-3 text-sm">
          <input type="checkbox" className="mt-0.5 h-5 w-5 accent-sky-700" checked={!off.includes(i)} onChange={(e) => setOff(e.target.checked ? off.filter((x) => x !== i) : [...off, i])} />
          <span className="min-w-0">
            <span className="block font-medium">{text(b.slots)}</span>
            <span className="block text-xs text-slate-500">
              {d.known > 0 && `${L(`suits ${b.fits}`, `يناسب ${b.fits}`)} · `}
              {b.slots.some((s) => s.roomId) && `${[...new Set(b.slots.map((s) => d.rooms[s.roomId ?? '']).filter(Boolean))].join(L(', ', '، '))} · `}
              {b.teachers.length ? `${L('free:', 'فاضي:')} ${b.teachers.slice(0, 3).join(L(', ', '، '))}` : <span className="text-rose-700">{L('an instructor is needed', 'محتاج مدرب')}</span>}
            </span>
          </span>
        </label>
      ))}
      {d.best.length === 0 && <p className="text-sm text-rose-700">{L('No free room at any of the usual times. Add your own time below.', 'مفيش قاعة فاضية في المواعيد المعتادة. ضيف ميعاد من عندك تحت.')}</p>}
      {d.skipped && <p className="text-xs text-amber-700">{text(d.skipped.slots)}: {L('the room is busy', 'القاعة مشغولة')}{d.skipped.with && ` (${d.skipped.with})`}</p>}
      {d.qualified === 0 && <p className="text-xs text-amber-700">{L('No instructor of this place is qualified for this level yet', 'لسه مفيش مدرب في المكان ده مؤهل للمستوى ده')}</p>}
      <div className="space-y-2 rounded-xl bg-slate-50 p-3">
        <p className="text-sm font-medium">{L('Another time', 'ميعاد تاني')}{own.length > 0 && `: ${text(own)}`}</p>
        <div className="flex flex-wrap gap-2">
          <select aria-label={L('Day', 'اليوم')} className={field} value={day} onChange={(e) => setDay(e.target.value)}>{[6, 0, 1, 2, 3, 4, 5].map((i) => <option key={i} value={i}>{dayName(i)}</option>)}</select>
          <input aria-label={L('Time', 'الساعة')} type="time" step={900} className={field} value={time} onChange={(e) => setTime(e.target.value)} />
          <Button size="sm" variant="outline" className="h-11" disabled={!time} onClick={() => setOwn([...own.filter((s) => s.dayOfWeek !== Number(day)), { dayOfWeek: Number(day), time }])}>{L('Add', 'ضيف')}</Button>
          {own.length > 0 && <Button size="sm" variant="ghost" className="h-11" onClick={() => setOwn([])}>{L('Clear', 'امسح')}</Button>}
        </div>
      </div>
      {options.length > 3 && <p className="text-xs text-rose-700">{L('Three times at most', '3 مواعيد بالكتير')}</p>}
      <div className="flex gap-2">
        <Button className="h-11 flex-1" disabled={act.isPending || !options.length || options.length > 3}
          onClick={() => act.mutate({ method: 'POST', body: { key: q.key, options }, done: L('The families are asked', 'السؤال اتبعت للعائلات') }, { onSuccess: onClose })}>
          {act.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{L(`Ask ${q.children.length} families`, `اسأل ${arCount(q.children.length, AR_NOUN.family)}`)}
        </Button>
        <Button variant="outline" className="h-11" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button>
      </div>
    </section>
  )
}

/** The answer of one child in the line: what the family said, or the desk writes it. */
export function ChildAnswer({ q, studentId }: { q: QueueDetail; studentId: string }) {
  const { dir } = useI18n()
  const act = usePollAction()
  const p = q.poll
  if (!p) return null
  const mine = p.answers[studentId]
  const options = p.options.map((o) => ({ id: o.id, label: compactSlots(o.slots, dayName, dir === 'rtl') }))
  if (p.ended) return <span className="text-xs text-slate-500">{!mine ? L('no answer', 'ماردش') : mine.length ? L('confirmed', 'أكد') : L('does not suit', 'مش مناسب')}</span>
  return (
    <select aria-label={L('His answer', 'رده')} disabled={act.isPending} value={!mine ? '' : mine.join(',') || 'NONE'}
      onChange={(e) => e.target.value && act.mutate({ method: 'PATCH', body: { pollId: p.id, studentId, picks: e.target.value === 'NONE' ? [] : e.target.value.split(',') }, done: L('The answer is saved', 'الرد اتسجل') })}
      className={`h-9 max-w-full rounded-lg border px-2 text-xs ${!mine ? 'border-slate-200 bg-white text-slate-600' : mine.length ? 'border-emerald-300 bg-emerald-50 text-emerald-800' : 'border-rose-200 bg-rose-50 text-rose-800'}`}>
      <option value="">{L('No answer yet', 'لسه ماردش')}</option>
      {mine && mine.length > 1 && <option value={mine.join(',')}>{options.filter((o) => mine.includes(o.id)).map((o) => o.label).join(L(' or ', ' أو '))}</option>}
      {options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
      <option value="NONE">{L('None suits', 'مفيش مناسب')}</option>
    </select>
  )
}
