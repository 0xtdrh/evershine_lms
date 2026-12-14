'use client'

/**
 * Whom does the desk invite to a group? (docs/design-waiting-list.md, batch 2 piece 3) The queue in turn: who suits the time
 * is ticked as far as the seats go. Taking a ticked child off needs a reason (written in his log); his place in line stays.
 */

import { useMemo, useState } from 'react'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { StatusPill, type Tone } from '@/components/ui/status-pill'
import type { QueueDetail } from '@/lib/waiting/queues'
import { firstInvited, inviteFit, type Fit, type InviteInput, type TimeSlot } from '@/lib/waiting/times-rules'

const FIT: Record<Fit, { label: () => string; tone: Tone }> = {
  YES: { label: () => L('The time suits him', 'الميعاد يناسبه'), tone: 'good' },
  MAYBE: { label: () => L('Times not known', 'مواعيده مش معروفة'), tone: 'neutral' },
  NO: { label: () => L('The time does not suit', 'الميعاد مش مناسب'), tone: 'bad' },
  OFFERED: { label: () => L('Has an offer or a group', 'معاه عرض أو جروب'), tone: 'new' },
}

/** The ticks of one time and one number of seats. Keep it mounted with key={time} so another time starts fresh. */
export function useInvite(q: QueueDetail, slots: TimeSlot[], optionId: string | null, seats: number | null) {
  const list = useMemo(() => q.children.map((c) => ({ ...c, fit: inviteFit({ offered: !!c.offerUntil || c.busy, times: c.times, answer: q.poll?.answers[c.studentId] ?? null }, slots, optionId) })), [q, slots, optionId])
  const first = useMemo(() => firstInvited(list, seats), [list, seats])
  const [changed, setChanged] = useState<Record<string, boolean>>({})
  const [reason, setReason] = useState('')
  const on = (id: string) => changed[id] ?? first.includes(id)
  const invite = list.filter((c) => c.fit !== 'OFFERED' && on(c.studentId)).map((c) => c.studentId)
  const dropped = first.filter((id) => changed[id] === false)
  const tooMany = seats !== null && invite.length > seats
  const body: InviteInput = { invite, skipped: dropped.length ? { ids: dropped, reason: reason.trim() } : null }
  return { list, on, toggle: (id: string, v: boolean) => setChanged((p) => ({ ...p, [id]: v })), invite, dropped, reason, setReason, tooMany, body, ready: !tooMany && (!dropped.length || reason.trim().length >= 3) }
}

export function InviteList({ v, seats }: { v: ReturnType<typeof useInvite>; seats: number | null }) {
  useI18n()
  return (
    <section className="space-y-2" data-testid="invite-list">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{L('Who gets the offer?', 'نعرض على مين؟')}</h3>
        <span className={`text-xs ${v.tooMany ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{seats === null ? arCountOr(v.invite.length) : L(`${v.invite.length} of ${seats} seats`, `${v.invite.length} من ${arCount(seats, AR_NOUN.place)}`)}</span>
      </div>
      <ol className="max-h-72 divide-y overflow-y-auto rounded-xl border bg-white">
        {v.list.map((c) => (
          <li key={c.studentId}>
            <label className={`flex min-h-11 items-center gap-3 px-3 py-2 text-sm ${c.fit === 'OFFERED' ? 'opacity-60' : 'cursor-pointer'}`}>
              <input type="checkbox" className="h-5 w-5 shrink-0 accent-sky-700" disabled={c.fit === 'OFFERED'} checked={c.fit !== 'OFFERED' && v.on(c.studentId)} onChange={(e) => v.toggle(c.studentId, e.target.checked)} />
              <span className="min-w-0 flex-1 truncate">{c.turn}. {c.name}</span>
              <span className="flex shrink-0 flex-wrap justify-end gap-1">{c.late && <StatusPill tone="bad">{L('Has late invoices', 'عليه متأخرات')}</StatusPill>}<StatusPill tone={FIT[c.fit].tone}>{FIT[c.fit].label()}</StatusPill></span>
            </label>
          </li>
        ))}
      </ol>
      {v.tooMany && <p className="text-xs text-rose-700">{L('More children than seats', 'الأطفال أكتر من الأماكن')}</p>}
      {v.dropped.length > 0 && (
        <label className="block space-y-1 text-sm">
          <span>{L(`Why not ${v.list.filter((c) => v.dropped.includes(c.studentId)).map((c) => c.name.split(' ')[0]).join(', ')}? (his place in line stays)`, `ليه مش ${v.list.filter((c) => v.dropped.includes(c.studentId)).map((c) => c.name.split(' ')[0]).join('، ')}؟ (الدور محفوظ)`)}</span>
          <input value={v.reason} onChange={(e) => v.setReason(e.target.value)} maxLength={200} className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3" />
        </label>
      )}
    </section>
  )
}
const arCountOr = (n: number) => L(n === 1 ? '1 child' : `${n} children`, arCount(n, AR_NOUN.child))
