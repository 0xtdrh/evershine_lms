'use client'

/**
 * Incomplete group at month end (owner 13/12) on the parent home.
 * SeatOffers      — «a seat for X»: take it or leave it (inside «needs your answer»).
 * TimeVotes       — two groups join: which times suit? (tick all that suit, or choose another solution)
 * GatheringStatus — the child's group is being completed: the seat is kept and there is no invoice.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { compactSlots, type Slot } from '@/lib/groups/slot-text'
import type { VoteOption } from '@/lib/groups/gather-join-rules'
import { VoteForm, type OtherGroup, type VoteBody } from '@/components/groups/incomplete/VoteForm'

interface Vote { gatheringId: string; studentId: string; child: string; group: string; until: string; options: VoteOption[]; others: OtherGroup[]; answer: { picks: string[]; wish: string | null } | null }
interface Data {
  votes: Vote[]
  offers: { id: string; studentId: string; child: string; group: string; branch: string; slots: Slot[]; until: string }[]
  waiting: { studentId: string; child: string; group: string; count: number; min: number; waitUntil: string }[]
}

export const useGathering = () => useQuery({ queryKey: ['family-gathering'], queryFn: () => fetchApi<Data>('/api/guardian-portal/gathering'), staleTime: 60_000, retry: false })

export function SeatOffers() {
  const { dir } = useI18n()
  const qc = useQueryClient()
  const { data } = useGathering()
  const send = useMutation({
    mutationFn: (b: { offerId: string; take: boolean }) => fetchApi<{ joined: boolean }>('/api/guardian-portal/gathering', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r) => { notify.success(r.joined ? L('The seat is yours', 'المكان بقى بتاعكم') : L('Thank you — you stay on the waiting list', 'شكرًا، ومكانكم في قايمة الانتظار زي ما هو')); void qc.invalidateQueries() },
    onError: (e: Error) => { notify.error(e.message); void qc.invalidateQueries({ queryKey: ['family-gathering'] }) },
  })
  if (!data?.offers.length) return null
  return (
    <>
      {data.offers.map((o) => (
        <div key={o.id} className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4" data-testid="seat-offer">
          <div>
            <p className="font-bold text-sky-950">{L(`A seat for ${o.child}`, `فيه مكان لـ ${o.child}`)}</p>
            <p className="text-sm text-sky-900">{[o.group, compactSlots(o.slots, dayName, dir === 'rtl'), o.branch].filter(Boolean).join(' · ')}</p>
            <p className="mt-1 text-xs text-sky-900">{L('Kept for you until', 'محجوز ليك لحد')} {new Date(o.until).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })}</p>
          </div>
          <div className="flex gap-2">
            <button type="button" disabled={send.isPending} onClick={() => send.mutate({ offerId: o.id, take: true })} className="min-h-11 flex-1 rounded-xl bg-sky-700 text-sm font-bold text-white disabled:opacity-60">{L('Take the seat', 'احجز المكان')}</button>
            <button type="button" disabled={send.isPending} onClick={() => send.mutate({ offerId: o.id, take: false })} className="min-h-11 flex-1 rounded-xl border border-slate-300 bg-white text-sm font-semibold text-slate-700 disabled:opacity-60">{L('Not this time', 'مش المرة دي')}</button>
          </div>
        </div>
      ))}
    </>
  )
}

function TimeVote({ v }: { v: Vote }) {
  useI18n()
  const qc = useQueryClient()
  const [edit, setEdit] = useState(!v.answer)
  const send = useMutation({
    mutationFn: (b: VoteBody) => fetchApi('/api/guardian-portal/gathering', { method: 'PUT', body: JSON.stringify({ gatheringId: v.gatheringId, studentId: v.studentId, ...b }) }),
    onSuccess: () => { notify.success(L('Thank you. We tell you the final time.', 'شكرًا. هنبلغكم بالميعاد النهائي.')); setEdit(false); void qc.invalidateQueries() },
    onError: (e: Error) => { notify.error(e.message); void qc.invalidateQueries({ queryKey: ['family-gathering'] }) },
  })
  const until = new Date(v.until).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  return (
    <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4" data-testid="time-vote">
      <div>
        <p className="font-bold text-sky-950">{L(`Which times suit ${v.child}?`, `أنهي ميعاد يناسب ${v.child}؟`)}</p>
        <p className="text-sm text-sky-900">{L(`We found a group to complete yours (${v.group}). Tick every time that suits.`, `لقينا جروب يكمّل جروبكم (${v.group}). علّم على كل المواعيد المناسبة.`)}</p>
        <p className="mt-1 text-xs text-sky-900">{L(`Answer until ${until}. No answer = any of them suits.`, `الرد لحد ${until}. ولو ماردّيتوش يبقى أي ميعاد مناسب.`)}</p>
      </div>
      {edit ? <VoteForm options={v.options} others={v.others} start={v.answer} pending={send.isPending} onSend={(b) => send.mutate(b)} />
        : <button type="button" onClick={() => setEdit(true)} className="min-h-11 text-sm font-semibold text-sky-800 underline">{L('Your answer is saved. Change it', 'ردكم اتسجل. غيّره')}</button>}
    </div>
  )
}

/** Inside «needs your answer»; with `answered` the ones already sent (they can be changed until the end). */
export function TimeVotes({ answered = false }: { answered?: boolean }) {
  const { data } = useGathering()
  return <>{data?.votes.filter((v) => !!v.answer === answered).map((v) => <TimeVote key={`${v.gatheringId}-${v.studentId}`} v={v} />)}</>
}

export function GatheringStatus({ studentId }: { studentId: string }) {
  useI18n()
  const { data } = useGathering()
  const w = data?.waiting.find((x) => x.studentId === studentId)
  if (!w) return null
  const link = 'inline-flex min-h-11 items-center text-sm font-semibold text-[#1E7FA0]'
  const by = new Date(`${w.waitUntil}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' })
  return (
    <div className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4" data-testid="gathering-status">
      <div className="flex items-center justify-between gap-2"><p className="font-semibold text-slate-900">{L(`${w.child}'s seat is kept`, `مكان ${w.child} محفوظ`)}</p><span className="text-xs text-slate-600">{L(`${w.count} of ${w.min}`, `${w.count} من ${w.min}`)}</span></div>
      <div className="flex gap-1" aria-hidden>{Array.from({ length: Math.min(w.min, 12) }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < w.count ? 'bg-emerald-500' : 'bg-slate-200'}`} />)}</div>
      <p className="text-xs text-slate-600">{L(`We are completing ${w.group}. There is no invoice until it starts, and you hear from us by ${by}.`, `بنكمّل ${w.group}. مفيش فاتورة لحد ما يبدأ، وهنرد عليك بحد أقصى ${by}.`)}</p>
      <div className="flex flex-wrap gap-x-4">
        <Link href={`/dashboard/my-children?child=${studentId}&tab=level`} className={link}>{L('Review last month', 'راجعوا الشهر اللي فات')}</Link>
        <Link href="/dashboard/more" className={link}>{L('Invite a friend', 'ادعي صاحبك')}</Link>
      </div>
    </div>
  )
}
