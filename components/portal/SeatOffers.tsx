'use client'

/**
 * «A seat for X» on the parent home (inside «needs your answer») and before the group rules. One card per group: two children
 * with two seats answer together, and the parents choose who takes a single seat (docs/design-waiting-list.md, batch 3).
 * Three answers: take it · this time does not suit (and which times do) · not interested any more.
 */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { compactSlots } from '@/lib/groups/slot-text'
import { shareSeats, type SeatAnswer } from '@/lib/waiting/family-rules'
import { ask } from '@/components/ui/confirm-dialog'
import { DayBand, isFull, type DayBandValue } from '@/components/register/DayBand'
import { useGathering, type SeatOffer } from './GatheringCard'

const plain = 'min-h-11 flex-1 rounded-xl border border-slate-300 bg-white px-2 text-sm font-semibold text-slate-700 disabled:opacity-60'

function OfferCard({ seats }: { seats: SeatOffer[] }) {
  const { dir } = useI18n()
  const qc = useQueryClient()
  const o = seats[0]
  const kids = [...new Map([...seats, ...seats.flatMap((s) => s.siblings)].map((k) => [k.studentId, k.child])).entries()].map(([studentId, child]) => ({ studentId, child }))
  const [chosen, setChosen] = useState(seats.map((s) => s.studentId))
  const [times, setTimes] = useState<DayBandValue | null>(null)
  const send = useMutation({
    mutationFn: async (list: SeatAnswer[]) => { for (const b of list) await fetchApi('/api/guardian-portal/gathering', { method: 'POST', body: JSON.stringify(b) }) },
    onSuccess: (_r, list) => {
      notify.success(list.some((b) => b.take) ? L('The seat is yours', 'المكان بقى بتاعكم') : list[0].no === 'NOT_INTERESTED' ? L('Done. Come back any time', 'تمام، خرجتوا من القايمة. أهلاً بيكم في أي وقت') : L('Thank you. Your place in line is the same', 'شكرًا. دوركم زي ما هو'), { id: 'seat-answer' })
      void qc.invalidateQueries()
    },
    onError: (e: Error) => { notify.error(e.message, { id: 'seat-answer' }); void qc.invalidateQueries({ queryKey: ['family-gathering'] }) },
  })
  const pick = (id: string) => setChosen((c) => (c.includes(id) ? c.filter((x) => x !== id) : seats.length === 1 ? [id] : c.length < seats.length ? [...c, id] : c))
  const take = () => {
    const s = shareSeats(seats, chosen)
    send.mutate([...s.take.map((t) => ({ offerId: t.seat.id, take: true, ...(t.studentId !== t.seat.studentId && { forStudentId: t.studentId }) })), ...s.back.map((x) => ({ offerId: x.id, take: false }))])
  }
  const no = (b: Pick<SeatAnswer, 'no' | 'times'>) => send.mutate(seats.map((s) => ({ offerId: s.id, take: false, ...b })))
  const leave = async () => {
    const names = seats.map((s) => s.child).join(L(' and ', ' و'))
    if (await ask(L(`${names} will leave the waiting list, and the seat goes to the next family.`, `${names} ${seats.length > 1 ? 'هيخرجوا' : 'هيخرج'} من قايمة الانتظار، والمكان يروح للعيلة اللي بعدكم.`), { title: L('Not interested any more?', 'مش مهتمين خلاص؟'), yes: L('Yes, leave the list', 'أيوه، نخرج'), no: L('Back', 'رجوع') })) no({ no: 'NOT_INTERESTED' })
  }
  const two = seats.length > 1
  return (
    <div className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50 p-4" data-testid="seat-offer">
      <div>
        <p className="font-bold text-sky-950">{two ? L(`${seats.length} seats for your children`, `فيه ${arCount(seats.length, AR_NOUN.place)} لأولادكم`) : kids.length > 1 ? L('One seat for your children', 'فيه مكان واحد لأولادكم') : L(`A seat for ${o.child}`, `فيه مكان لـ ${o.child}`)}</p>
        <p className="text-sm text-sky-900">{[o.group, compactSlots(o.slots, dayName, dir === 'rtl'), o.branch].filter(Boolean).join(' · ')}</p>
        <p className="mt-1 text-xs text-sky-900">{L('Kept for you until', 'محجوز ليك لحد')} {new Date(o.until).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })}</p>
      </div>
      {times ? (
        <>
          <p className="text-sm font-semibold text-sky-950">{L('Which times suit you? (optional)', 'إيه المواعيد اللي تناسبكم؟ (اختياري)')}</p>
          <DayBand value={times} onChange={setTimes} />
          <div className="flex gap-2">
            <button type="button" disabled={send.isPending || (!!(times.days.length || times.band) && !isFull(times))} onClick={() => no({ no: 'TIME', ...(isFull(times) && { times }) })} className="min-h-11 flex-1 rounded-xl bg-sky-700 px-2 text-sm font-bold text-white disabled:opacity-60">{L('Send, and keep our place', 'ابعت ودورنا محفوظ')}</button>
            <button type="button" disabled={send.isPending} onClick={() => setTimes(null)} className="min-h-11 px-4 text-sm font-semibold text-sky-900">{L('Back', 'رجوع')}</button>
          </div>
        </>
      ) : (
        <>
          {kids.length > 1 && (
            <div className="space-y-2" role="group" aria-label={L('Who takes the seat?', 'مين ياخد المكان؟')}>
              {!two && <p className="text-sm font-semibold text-sky-950">{L('Who takes it? The other keeps the place in line.', 'مين ياخده؟ والتاني دوره محفوظ.')}</p>}
              {kids.map((k) => (
                <label key={k.studentId} className="flex min-h-11 cursor-pointer items-center gap-3 rounded-xl border border-sky-200 bg-white px-3 text-sm font-medium">
                  <input type={two ? 'checkbox' : 'radio'} className="h-5 w-5 accent-sky-700" checked={chosen.includes(k.studentId)} onChange={() => pick(k.studentId)} />{k.child}
                </label>
              ))}
            </div>
          )}
          <button type="button" disabled={send.isPending || !chosen.length} onClick={take} className="min-h-12 w-full rounded-xl bg-sky-700 text-sm font-bold text-white disabled:opacity-60">{chosen.length > 1 ? L(`Take the ${chosen.length} seats`, `احجز الـ ${arCount(chosen.length, AR_NOUN.place)}`) : L('Take the seat', 'احجز المكان')}</button>
          <div className="flex gap-2">
            <button type="button" disabled={send.isPending} onClick={() => setTimes({ days: [], band: null })} className={plain}>{L('The time does not suit', 'الميعاد مش مناسب')}</button>
            <button type="button" disabled={send.isPending} onClick={() => void leave()} className={plain}>{L('Not interested', 'مش مهتم')}</button>
          </div>
        </>
      )}
    </div>
  )
}

export function SeatOffers() {
  useI18n()
  const { data } = useGathering()
  const groups = new Map<string, SeatOffer[]>()
  for (const s of data?.offers ?? []) groups.set(s.groupId, [...(groups.get(s.groupId) ?? []), s])
  return <>{[...groups.values()].map((seats) => <OfferCard key={seats.map((s) => s.id).join()} seats={seats} />)}</>
}
