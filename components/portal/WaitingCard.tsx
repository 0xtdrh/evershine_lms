'use client'

/**
 * A child in the waiting list, on the parent home under his card (docs/design-waiting-list.md, batch 3): his place in line,
 * how far the group is, the times that suit, what he can do until then, a link for a friend, and «we do not wait any more».
 * Never a date we cannot promise, and no other child's name.
 */

import { time12 } from '@/lib/groups/slot-text'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Clock, Hammer, MapPin, MonitorPlay, Share2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { shareLink } from '@/lib/share-link'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { compactSlots } from '@/lib/groups/slot-text'
import { BAND_TEXT, type Band } from '@/lib/register/wish'
import { LEAVE_REASONS } from '@/lib/waiting/rules'
import { FAMILY_LEAVE_REASONS, type FamilyStep } from '@/lib/waiting/family-rules'
import type { FamilyWait } from '@/lib/waiting/family'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { DayBand, isFull, type DayBandValue } from '@/components/register/DayBand'

const KEY = ['family-waiting']
const useWaits = () => useQuery({ queryKey: KEY, queryFn: () => fetchApi<FamilyWait[]>('/api/guardian-portal/waiting'), staleTime: 60_000, retry: false })
const row = 'flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-800'
const act = 'min-h-11 shrink-0 px-1 font-semibold text-[#1E7FA0] disabled:opacity-50'
const DONE: Record<FamilyStep['do'], () => string> = {
  TIMES: () => L('Saved. We look for a group at your times', 'اتسجلت. هندوّر على جروب في مواعيدكم'),
  SEAT: () => L('The seat is kept for you. Answer at the top of the page', 'المكان اتحجز ليكم. ردوا من أول الصفحة'),
  RECORDED: () => L('We got it. The branch will call you', 'وصلنا. الفرع هيكلمكم'),
  WORKSHOP: () => L('Saved. You can change it until the day', 'اتسجلت. تقدروا تغيّروها لحد يومها'),
  LEAVE: () => L('Done. Come back any time', 'تمام. أهلاً بيكم في أي وقت'),
}

function WaitingCard({ w, others = [] }: { w: FamilyWait; others?: FamilyWait[] }) {
  const { dir } = useI18n()
  const qc = useQueryClient()
  const [sheet, setSheet] = useState<'TIMES' | 'LEAVE' | null>(null)
  const [times, setTimes] = useState<DayBandValue>({ days: w.times?.days ?? [], band: (w.times?.band as Band | undefined) ?? null })
  const send = useMutation({
    mutationFn: async (b: FamilyStep) => {
      const r = await fetchApi('/api/guardian-portal/waiting', { method: 'POST', body: JSON.stringify(b) })
      // S1000: times, the workshop answer and leaving are for every child on the card (a seat / the recorded course stay one child)
      for (const o of others) {
        if (b.do === 'TIMES' || b.do === 'LEAVE') await fetchApi('/api/guardian-portal/waiting', { method: 'POST', body: JSON.stringify({ ...b, entryId: o.entryId }) })
        else if (b.do === 'WORKSHOP' && o.workshop?.id === b.workshopId) await fetchApi('/api/guardian-portal/waiting', { method: 'POST', body: JSON.stringify({ ...b, entryId: o.entryId }) })
      }
      return r
    },
    onSuccess: async (_r, b) => {
      notify.success(DONE[b.do](), { id: 'waiting-card' })
      setSheet(null)
      if (b.do === 'SEAT') window.scrollTo({ top: 0, behavior: 'smooth' })
      await qc.invalidateQueries({ queryKey: b.do !== 'SEAT' && b.do !== 'LEAVE' ? KEY : undefined })
    },
    onError: (e: Error) => { notify.error(e.message); void qc.invalidateQueries({ queryKey: KEY }) },
  })
  const course = [w.course, w.level].filter(Boolean).join(' — ')
  const kids = [w, ...others]
  const names = kids.map((k) => k.child)
  const namesAr = names.length > 1 ? `${names.slice(0, -1).join('، ')} و${names[names.length - 1]}` : names[0]
  const namesEn = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}` : names[0]
  const turns = kids.map((k) => k.turn).sort((a, b) => a - b)
  const friend = () => shareLink(L(`Join us in ${w.course} at TechNova, the group is being completed!`, `تعالى معانا في ${w.course} في TechNova، الجروب بيكمل!`) + (w.friend!.code ? L(`\nOur code: ${w.friend!.code}`, `\nالكود بتاعنا: ${w.friend!.code}`) : ''), `${window.location.origin}${w.friend!.path}`)
  const g = w.gathered
  const full = !!g && g.count >= g.needed
  return (
    <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" data-testid="waiting-card">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <p className="font-semibold text-slate-900">{others.length ? L(`${namesEn} are in the waiting list`, `${namesAr} في قايمة الانتظار`) : L(`${w.child} is in the waiting list`, `${w.child} في قايمة الانتظار`)}</p>
          <p className="text-sm text-slate-600">{course} · {w.branch}</p>
        </div>
        <span className="shrink-0 rounded-full bg-sky-100 px-3 py-1 text-sm font-bold text-sky-900" data-testid="waiting-turn">{others.length ? L(`Numbers ${turns.join(' & ')}`, `الدور ${turns.join(' و ')}`) : L(`Number ${w.turn}`, `الدور ${w.turn}`)}</span>
      </div>
      {g && (
        <div className="space-y-1">
          <div className="flex gap-1" aria-hidden>{Array.from({ length: Math.min(g.needed, 12) }, (_, i) => <span key={i} className={`h-2 flex-1 rounded-full ${i < g.count ? 'bg-emerald-500' : 'bg-slate-200'}`} />)}</div>
          <p className="text-xs text-slate-600">{full ? L('Enough children for a group. We tell you the time as soon as it is ready.', 'العدد كفّى لجروب. هنبلغكم بالميعاد أول ما يجهز.') : L(`${g.count} of ${g.needed} for a new group. We tell you as soon as there is a seat.`, `${g.count} من ${g.needed} لجروب جديد. هنبلغكم أول ما يكون فيه مكان.`)}</p>
        </div>
      )}
      {w.workshop && (
        <div className="space-y-2 rounded-xl border border-violet-200 bg-violet-50 p-3" data-testid="waiting-workshop">
          <p className="flex items-center gap-2 text-sm font-bold text-violet-950"><Hammer className="h-4 w-4 shrink-0" aria-hidden />{L(`A free workshop: ${w.workshop.title}`, `ورشة مجانية: ${w.workshop.title}`)}</p>
          <p className="text-sm text-violet-900">{new Date(`${w.workshop.date}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })} · {time12(w.workshop.time, L('en', 'ar') === 'ar')} · {w.workshop.online ? L('Online', 'أونلاين') : w.branch}{w.workshop.note && <span className="block text-xs">{w.workshop.note}</span>}</p>
          <div className="flex gap-2">
            {([[true, L('We are coming', 'جايين')], [false, L('We cannot', 'مش هنقدر')]] as const).map(([coming, text]) => (
              <button key={text} type="button" aria-pressed={w.workshop!.coming === coming} disabled={send.isPending || w.workshop!.coming === coming} onClick={() => send.mutate({ do: 'WORKSHOP', entryId: w.entryId, workshopId: w.workshop!.id, coming })}
                className={`min-h-11 flex-1 rounded-xl border text-sm font-bold ${w.workshop!.coming === coming ? 'border-violet-700 bg-violet-700 text-white' : 'border-violet-300 bg-white text-violet-900 disabled:opacity-50'}`}>{w.workshop!.coming === coming ? `✓ ${text}` : text}</button>
            ))}
          </div>
          {w.workshop.ticket && <a href="/dashboard/events" className="block text-center text-sm font-semibold text-violet-800 underline">{w.workshop.online ? L('The link and your ticket are on the events page', 'اللينك والتذكرة في صفحة الفعاليات') : L(`Your ticket ${w.workshop.ticket} is on the events page (show it at the door)`, `تذكرتكم ${w.workshop.ticket} في صفحة الفعاليات (وريها على الباب)`)}</a>}
        </div>
      )}
      {w.level && (
        <button type="button" onClick={() => setSheet('TIMES')} className={`${row} w-full text-start`}>
          <Clock className="h-4 w-4 shrink-0 text-sky-700" aria-hidden />
          <span className="min-w-0 flex-1">{w.times ? `${w.times.days.map((d) => dayName(d)).join(L(', ', '، '))} · ${L(BAND_TEXT[w.times.band as Band].en, BAND_TEXT[w.times.band as Band].ar)}` : L('Tell us the times that suit you', 'قولوا لنا المواعيد اللي تناسبكم')}</span>
          <span className="shrink-0 font-semibold text-[#1E7FA0]">{w.times ? L('Change', 'غيّر') : L('Choose', 'اختار')}</span>
        </button>
      )}
      {(w.meanwhile.groups.length > 0 || w.meanwhile.recorded) && (
        <div className="space-y-2">
          <p className="text-xs font-semibold text-slate-600">{L('Until your turn comes (the place stays)', 'لحد ما ييجي الدور (ودوركم محفوظ)')}</p>
          {w.meanwhile.groups.map((x) => (
            <div key={x.id} className={row}>
              <MapPin className="h-4 w-4 shrink-0 text-emerald-700" aria-hidden /><span className="min-w-0 flex-1">{[x.branch, compactSlots(x.slots, dayName, dir === 'rtl')].filter(Boolean).join(' · ')}</span>
              <button type="button" disabled={send.isPending} onClick={() => send.mutate({ do: 'SEAT', entryId: w.entryId, groupId: x.id })} className={act}>{L('Keep the seat', 'احجز المكان')}</button>
            </div>
          ))}
          {w.meanwhile.recorded && (
            <div className={row}>
              <MonitorPlay className="h-4 w-4 shrink-0 text-violet-700" aria-hidden /><span className="min-w-0 flex-1">{L('Start with the recorded course', 'ابدأوا بالكورس المسجّل')}</span>
              {w.meanwhile.recorded === 'ASKED' ? <span className="shrink-0 text-xs text-slate-600">{L('We will call you', 'هنكلمكم')}</span> : <button type="button" disabled={send.isPending} onClick={() => send.mutate({ do: 'RECORDED', entryId: w.entryId })} className={act}>{L('We want it', 'عايزينه')}</button>}
            </div>
          )}
        </div>
      )}
      <div className="flex flex-wrap items-center justify-between gap-2">
        {w.friend && <button type="button" onClick={friend} className="inline-flex min-h-11 items-center gap-2 text-sm font-semibold text-[#1E7FA0]"><Share2 className="h-4 w-4" aria-hidden />{L('Send to a friend', 'ابعت لصاحبك')}</button>}
        <button type="button" onClick={() => setSheet('LEAVE')} className="min-h-11 text-sm text-slate-600 underline">{L('We do not wait any more', 'مش مستنيين خلاص')}</button>
      </div>

      <BottomSheet open={sheet === 'TIMES'} onClose={() => setSheet(null)} title={L(`Times that suit ${namesEn}`, `المواعيد اللي تناسب ${namesAr}`)}>
        <div className="space-y-4">
          <DayBand value={times} onChange={setTimes} />
          <button type="button" disabled={!isFull(times) || send.isPending} onClick={() => isFull(times) && send.mutate({ do: 'TIMES', entryId: w.entryId, times })} className="min-h-12 w-full rounded-xl bg-sky-700 font-bold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
          <p className="text-xs text-slate-600">{L('Your place in line stays the same.', 'دوركم في القايمة زي ما هو.')}</p>
        </div>
      </BottomSheet>
      <BottomSheet open={sheet === 'LEAVE'} onClose={() => setSheet(null)} title={L('Why do you leave the list?', 'إيه سبب الخروج من القايمة؟')}>
        <div className="space-y-2">
          {FAMILY_LEAVE_REASONS.map((r) => <button key={r} type="button" disabled={send.isPending} onClick={() => send.mutate({ do: 'LEAVE', entryId: w.entryId, reason: r })} className={`${row} w-full text-start disabled:opacity-50`}>{L(LEAVE_REASONS[r][0], LEAVE_REASONS[r][1])}</button>)}
          <p className="text-xs text-slate-600">{others.length ? L(`${namesEn} lose their places in line. You can join again any time, from the end.`, `${namesAr} هيسيبوا دورهم. تقدروا ترجعوا في أي وقت، من آخر القايمة.`) : L(`${w.child} loses the place in line. You can join again any time, from the end.`, `${w.child} هيسيب دوره. تقدروا ترجعوا في أي وقت، من آخر القايمة.`)}</p>
        </div>
      </BottomSheet>
    </div>
  )
}

/** The waits of one child; a seat that waits for an answer is shown in «needs your answer» instead. */
export function WaitingCards({ studentId }: { studentId: string }) {
  useI18n()
  const { data } = useWaits()
  const all = (data ?? []).filter((w) => !w.offered)
  return <>{all.filter((w) => w.studentId === studentId).map((w) => {
    // S1000: brothers and sisters in the same line → one card, under the child who is first in line
    const sibs = all.filter((x) => x.queue === w.queue && x.studentId !== w.studentId)
    const lead = sibs.filter((x) => x.turn < w.turn).sort((a, b) => a.turn - b.turn)[0]
    if (lead) return <p key={w.entryId} data-testid="waiting-with-sibling" className="rounded-xl bg-sky-50 px-3 py-2 text-sm text-sky-900">{L(`${w.child} is waiting with ${lead.child} for ${w.course}: see ${lead.child}'s card`, `${w.child} ${w.girl ? 'مستنية' : 'مستني'} مع ${lead.child} في ${w.course}: التفاصيل في كارت ${lead.child}`)}</p>
    return <WaitingCard key={w.entryId} w={w} others={sibs} />
  })}</>
}
