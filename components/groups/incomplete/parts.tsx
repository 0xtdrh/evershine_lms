'use client'

/** Small pieces shared by the «incomplete groups» cards: seats bar, people to call, seat offers. */

import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { ChevronDown, MessageCircle, Phone } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { whatsappLink } from '@/lib/messages/render'
import type { Offer, Person } from './types'

/** One box per seat of the minimum: taken (green), no answer yet (amber), missing (grey). */
export function SeatsBar({ taken, pending = 0, min }: { taken: number; pending?: number; min: number }) {
  return (
    <div className="flex gap-1" role="img" aria-label={L(`${taken + pending} of ${min}`, `${taken + pending} من ${min}`)}>
      {Array.from({ length: Math.min(min, 12) }, (_, i) => (
        <span key={i} className={`h-2 flex-1 rounded-full ${i < taken ? 'bg-emerald-500' : i < taken + pending ? 'bg-amber-400' : 'bg-slate-200'}`} />
      ))}
    </div>
  )
}

const round = 'flex h-11 w-11 shrink-0 items-center justify-center rounded-full border'

export function Contact({ p, text }: { p: Person; text: string }) {
  if (!p.phone) return <span className="text-xs text-slate-500">{L('no phone', 'مفيش رقم')}</span>
  return (
    <span className="flex shrink-0 gap-1.5">
      <a href={`tel:${p.phone}`} aria-label={L(`Call ${p.parent ?? p.name}`, `كلّم ${p.parent ?? p.name}`)} className={`${round} border-slate-200 bg-white text-slate-700`}><Phone className="h-4 w-4" /></a>
      <a href={whatsappLink(p.phone, text) ?? undefined} target="_blank" rel="noopener noreferrer" aria-label={L(`WhatsApp ${p.parent ?? p.name}`, `واتساب ${p.parent ?? p.name}`)} className={`${round} border-emerald-200 bg-emerald-50 text-emerald-700`}><MessageCircle className="h-4 w-4" /></a>
    </span>
  )
}

/** Students who stopped in this level: staff call them (never an automatic message). */
export function FormerList({ people, group, open = false }: { people: Person[]; group: string; open?: boolean }) {
  const [show, setShow] = useState(open)
  if (!people.length) return null
  return (
    <div>
      <button type="button" onClick={() => setShow(!show)} aria-expanded={show} className="flex min-h-11 w-full items-center justify-between gap-2 text-sm text-slate-800">
        <span>{L('Call students who stopped', 'كلّم اللي وقفوا')}</span>
        <span className="flex items-center gap-1 text-xs text-slate-500">{people.length}<ChevronDown className={`h-4 w-4 transition ${show ? 'rotate-180' : ''}`} aria-hidden /></span>
      </button>
      {show && (
        <ul className="divide-y divide-slate-100">
          {people.map((p) => (
            <li key={p.studentId} className="flex items-center justify-between gap-2 py-2">
              <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{p.name}</span><span className="block truncate text-xs text-slate-500">{p.parent}</span></span>
              <Contact p={p} text={`أهلاً، معاك TechNova. فيه مكان لـ ${p.name} في ${group}. تحبوا ترجعوا معانا؟`} />
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

const statusText = (s: Offer['status']) => ({
  OFFERED: L('waiting for the answer', 'مستنيين الرد'), ACCEPTED: L('joined', 'دخل'), DECLINED: L('said no', 'اعتذروا'), EXPIRED: L('no answer', 'ماردّوش'), CLOSED: L('closed', 'اتقفل'),
})[s]

/** Seats offered to the waiting list; staff may write the answer after a phone call. */
export function Offers({ offers, group, canAnswer }: { offers: Offer[]; group: string; canAnswer: boolean }) {
  const qc = useQueryClient()
  const answer = useMutation({
    mutationFn: (b: { offerId: string; take: boolean }) => fetchApi<{ joined: boolean }>('/api/groups/gathering', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r) => { notify.success(r.joined ? L('Joined the group', 'دخل الجروب') : L('Saved — the next family is asked', 'اتسجل، وبنسأل اللي بعده')); void qc.invalidateQueries({ queryKey: ['incomplete-groups'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!offers.length) return null
  const until = (o: Offer, ar: boolean) => new Date(o.until).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', hour: 'numeric', minute: '2-digit' })
  return (
    <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-3" data-testid="seat-offers">
      {offers.map((o) => (
        <li key={o.id} className="space-y-2 py-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="min-w-0"><span className="block truncate text-sm font-medium text-slate-900">{o.name}</span><span className="block text-xs text-slate-500">{statusText(o.status)}{o.status === 'OFFERED' ? L(` · until ${until(o, false)}`, ` · لحد ${until(o, true)}`) : ''}</span></span>
            {o.status === 'OFFERED' && <Contact p={o} text={`أهلاً، معاك TechNova. فيه مكان لـ ${o.name} في ${group}، محجوز ليكم لحد ${until(o, true)}. تحبوا تاخدوه؟`} />}
          </div>
          {o.status === 'OFFERED' && canAnswer && (
            <div className="flex gap-2">
              <Button size="sm" variant="outline" className="min-h-11 flex-1" disabled={answer.isPending} onClick={() => answer.mutate({ offerId: o.id, take: true })}>{L('They take it', 'وافقوا')}</Button>
              <Button size="sm" variant="ghost" className="min-h-11 flex-1" disabled={answer.isPending} onClick={() => answer.mutate({ offerId: o.id, take: false })}>{L('They said no', 'اعتذروا')}</Button>
            </div>
          )}
        </li>
      ))}
    </ul>
  )
}
