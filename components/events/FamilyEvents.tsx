'use client'

/**
 * Events batch 1 — the family's events page: events that suit one of the children (age, «our students only», price for
 * this family), book in two taps (choose the children, agree to the terms / photos), the family's tickets (QR + pickup
 * code), «add to my calendar», and cancel inside the event's window (money back to the wallet).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { QRCodeSVG } from 'qrcode.react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { ask } from '@/components/ui/confirm-dialog'
import { CalendarPlus, Loader2, PartyPopper, Ticket, UserPlus } from 'lucide-react'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { InviteFriends } from './marketing/InviteFriends'
import { BOOKING_TEXT, KIND_ICON, KIND_TEXT, money } from './labels'

interface Ev {
  id: string; slug: string; kind: string; title: { en: string; ar: string }; description: { en: string | null; ar: string | null }; when: { en: string; ar: string }
  place: string; seatsLeft: number | null; waitingList: boolean; photoRule: string; terms: { en: string | null; ar: string | null }; cancelHours: number; adultPrice: number
  offer?: { pct: number; why: string } | null; line?: { en: string; ar: string } | null; share?: boolean
  children: { key: string; memberId: string | null; studentId: string | null; name: string; price: number }[]
}
interface Bk { eventId: string; share?: boolean; onlineUrl?: string | null; id: string; ticket: string; pickupCode: string; status: string; total: number; slug: string; title: { en: string; ar: string }; when: { en: string; ar: string }; people: { id: string; kind: string; name: string }[]; invoice: { id: string; total: number; paid: number; status: string } | null; mayCancel: boolean; done: boolean; rating: number | null; mayRate: boolean }

export function FamilyEvents() {
  useI18n()
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['family-events'], queryFn: () => fetchApi<{ events: Ev[]; bookings: Bk[] }>('/api/guardian-portal/events') })
  const refresh = () => qc.invalidateQueries({ queryKey: ['family-events'] })
  const cancel = useMutation({
    mutationFn: (id: string) => fetchApi<{ refunded: number }>(`/api/guardian-portal/events/bookings/${id}/cancel`, { method: 'POST' }),
    onSuccess: (r) => { notify.success(r.refunded ? L(`Cancelled: ${r.refunded} EGP back in your wallet`, `اتلغى: ${r.refunded} ج رجعوا للمحفظة`) : L('Cancelled', 'اتلغى')); refresh() },
    onError: (e: Error) => notify.error(e.message),
  })
  const [invite, setInvite] = useState<{ id: string; child: string | null } | null>(null)
  if (isLoading) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const live = (data?.bookings ?? []).filter((b) => b.status !== 'CANCELLED')

  return (
    <div className="space-y-4">
      {!!live.length && (
        <section className="space-y-2">
          <h2 className="flex items-center gap-1 text-sm font-semibold text-slate-800"><Ticket className="h-4 w-4" /> {L('Your tickets', 'تذاكركم')}</h2>
          {live.map((b) => (
            <div key={b.id} className="flex gap-3 rounded-2xl border border-slate-200 bg-white p-3">
              {b.status === 'CONFIRMED' && !b.done && <div className="keep-light shrink-0 rounded-lg bg-white p-1"><QRCodeSVG value={`EV-${b.ticket}`} size={84} /></div>}
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex items-start justify-between gap-2"><b className="text-slate-900">{L(b.title.en, b.title.ar)}</b><StatusPill status={b.status}>{BOOKING_TEXT()[b.status]}</StatusPill></div>
                <p className="text-xs text-slate-600">{L(b.when.en, b.when.ar)}</p>
                <p className="text-xs text-slate-600">{b.people.map((p) => p.name).join('، ')}</p>
                {b.status === 'CONFIRMED' && !b.done && <p className="text-xs">{L('Ticket', 'التذكرة')} <b dir="ltr">EV-{b.ticket}</b> · {L('Pickup code', 'كود الاستلام')} <b dir="ltr">{b.pickupCode}</b></p>}
                {b.invoice && b.invoice.paid < b.invoice.total && <a href={`/dashboard/fees?pay=${b.invoice.id}`} className="inline-flex min-h-10 items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-800">{L(`Pay ${money(b.invoice.total - b.invoice.paid)}`, `ادفع ${money(b.invoice.total - b.invoice.paid)}`)}</a>}
                {b.mayRate && <RateBox id={b.id} onDone={refresh} />}
                {b.rating != null && <p className="text-xs text-slate-600">{L('Your rating', 'تقييمكم')} <span dir="ltr">{FACES[b.rating]}</span></p>}
                {!b.done && b.onlineUrl && <a href={b.onlineUrl} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center rounded-lg bg-indigo-600 px-3 text-sm font-semibold text-white">{L('Join online', 'ادخل أونلاين')}</a>}
                {!b.done && <div className="flex flex-wrap gap-2 pt-1">
                  <a href={`/api/public/events/${b.slug}/ics`} className="inline-flex min-h-10 items-center gap-1 text-sm text-indigo-700"><CalendarPlus className="h-3.5 w-3.5" /> {L('Add to my calendar', 'ضيفها للتقويم')}</a>
                  {b.share && <button type="button" className="inline-flex min-h-9 items-center gap-1 rounded-lg bg-amber-100 px-2 text-xs font-semibold text-amber-900" onClick={() => setInvite({ id: b.eventId, child: b.people.find((p) => p.kind === 'CHILD')?.name ?? null })}><UserPlus className="h-3.5 w-3.5" /> {L('Invite friends', 'اعزم أصحابك')}</button>}
                  {b.mayCancel && <button type="button" className="min-h-10 px-2 text-sm text-rose-700" onClick={async () => { if (await ask(L('Cancel this booking? Paid money goes back to your wallet.', 'تلغي الحجز؟ الفلوس المدفوعة هترجع للمحفظة.'))) cancel.mutate(b.id) }}>{L('Cancel', 'الغي')}</button>}
                </div>}
              </div>
            </div>
          ))}
        </section>
      )}

      <section className="space-y-2">
        <h2 className="flex items-center gap-1 text-sm font-semibold text-slate-800"><PartyPopper className="h-4 w-4" /> {L('Events for your children', 'فعاليات لأولادكم')}</h2>
        {!data?.events.length && <ListEmpty icon={PartyPopper} title={L('No events right now', 'مفيش فعاليات دلوقتي')} hint={L('We tell you when a new event suits your children.', 'هنبلّغكم لما فعالية جديدة تناسب أولادكم.')} />}
        {(data?.events ?? []).map((e) => <EventCard key={e.id} e={e} onBooked={refresh} onInvite={() => setInvite({ id: e.id, child: null })} />)}
      </section>
      {invite && <InviteFriends eventId={invite.id} child={invite.child} onClose={() => setInvite(null)} />}
    </div>
  )
}

const offerText = (o: { pct: number; why: string }) => o.why === 'EARLY' ? L(`${o.pct}% early booking offer (already in the price)`, `خصم ${o.pct}% للحجز المبكر (محسوب في السعر)`) : o.why === 'FRIEND' ? L(`${o.pct}% a friend’s invitation (already in the price)`, `خصم ${o.pct}% دعوة صاحب (محسوب في السعر)`) : L(`${o.pct}% for you (already in the price)`, `خصم ${o.pct}% ليكم (محسوب في السعر)`)

const FACES = ['', '😞', '🙁', '😐', '🙂', '😍']

/** How was it? 1-5 faces + a few words, once (2 or less is followed up by the team). */
function RateBox({ id, onDone }: { id: string; onDone: () => void }) {
  const [rating, setRating] = useState(0)
  const [note, setNote] = useState('')
  const [show, setShow] = useState(false)
  const send = useMutation({
    mutationFn: () => fetchApi(`/api/guardian-portal/events/bookings/${id}/rate`, { method: 'POST', body: JSON.stringify({ rating, note: note || null, show: rating >= 4 && !!note.trim() && show }) }),
    onSuccess: () => { notify.success(L('Thank you!', 'شكرًا!')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="space-y-2 rounded-xl bg-indigo-50 p-2">
      <p className="text-xs font-medium text-indigo-900">{L('How was it?', 'كانت إزاي؟')}</p>
      <div className="flex gap-1" dir="ltr">
        {[1, 2, 3, 4, 5].map((n) => (
          <button key={n} type="button" aria-label={L(`${n} of 5`, `${n} من 5`)} onClick={() => setRating(n)} className={`rounded-lg px-2 py-1 text-xl ${rating === n ? 'bg-white ring-2 ring-indigo-400' : 'opacity-70'}`}>{FACES[n]}</button>
        ))}
      </div>
      {rating > 0 && <>
        <textarea value={note} onChange={(ev) => setNote(ev.target.value)} maxLength={500} rows={2} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-xs" placeholder={L('A few words (optional)', 'كلمتين (لو حابين)')} />
        {rating >= 4 && note.trim() && <label className="flex items-start gap-2 text-xs text-slate-700"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={show} onChange={(x) => setShow(x.target.checked)} /> {L('You may show my words on your event pages (first name only)', 'موافق كلامي يظهر في صفحات فعالياتكم (بالاسم الأول بس)')}</label>}
        <button type="button" disabled={send.isPending} onClick={() => send.mutate()} className="rounded-lg bg-indigo-600 px-3 py-1 text-xs font-medium text-white">{L('Send', 'ابعت')}</button>
      </>}
    </div>
  )
}

function EventCard({ e, onBooked, onInvite }: { e: Ev; onBooked: () => void; onInvite: () => void }) {
  const [open, setOpen] = useState(false)
  const [chosen, setChosen] = useState<string[]>([])
  const [adults, setAdults] = useState(0)
  const [photos, setPhotos] = useState(true)
  const [terms, setTerms] = useState(false)
  const [busy, setBusy] = useState(false)
  const needTerms = e.photoRule === 'TERMS' || !!(e.terms.ar || e.terms.en)
  const total = e.children.filter((c) => chosen.includes(c.key)).reduce((s, c) => s + c.price, 0) + adults * e.adultPrice
  const full = e.seatsLeft !== null && e.seatsLeft < Math.max(1, chosen.length)
  const book = async () => {
    setBusy(true)
    try {
      const r = await fetchApi<{ status: string }>('/api/guardian-portal/events', { method: 'POST', body: JSON.stringify({ eventId: e.id, people: e.children.filter((c) => chosen.includes(c.key)).map((c) => ({ memberId: c.memberId, studentId: c.studentId })), adults, photoConsent: e.photoRule === 'ASK' ? photos : null, termsAccepted: terms || !needTerms }) })
      notify.success(r.status === 'WAITING' ? L('Full: you are on the waiting list', 'كاملة: انتو في قائمة الانتظار') : L('Booked! Your ticket is above.', 'اتحجز! التذكرة فوق.'))
      setOpen(false); setChosen([]); onBooked()
    } catch (err) { notify.error(err instanceof Error ? err.message : String(err)) } finally { setBusy(false) }
  }
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-3">
      <p className="text-xs text-slate-500">{KIND_ICON[e.kind]} {KIND_TEXT()[e.kind]}{e.place ? ` · ${e.place}` : ''}</p>
      <b className="block text-slate-900">{L(e.title.en, e.title.ar)}</b>
      <p className="text-sm text-slate-600">{L(e.when.en, e.when.ar)}</p>
      {(e.description.ar || e.description.en) && <p className="mt-1 whitespace-pre-line text-sm text-slate-700">{L(e.description.en || e.description.ar || '', e.description.ar || e.description.en || '')}</p>}
      {e.offer && e.children.some((c) => c.price > 0) && <p className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">🎁 {offerText(e.offer)}</p>}
      <p className={`mt-1 text-xs ${e.line ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{e.line ? L(e.line.en, e.line.ar) : e.seatsLeft === null ? '' : e.seatsLeft > 0 ? L(`${e.seatsLeft} seats left`, `فاضل ${arCount(e.seatsLeft, AR_NOUN.place)}`) : e.waitingList ? L('Full: waiting list open', 'كاملة: قائمة الانتظار مفتوحة') : L('Full', 'كاملة')}</p>
      {!open ? <div className="mt-2 flex flex-wrap gap-2"><Button size="sm" onClick={() => setOpen(true)}>{L('Book', 'احجز')}</Button>{e.share && <Button size="sm" variant="outline" onClick={onInvite}><UserPlus className="me-1 h-4 w-4" /> {L('Invite friends', 'اعزم أصحابك')}</Button>}</div> : (
        <div className="mt-2 space-y-2 rounded-xl bg-slate-50 p-2">
          {e.children.map((c) => (
            <label key={c.key} className="flex items-center justify-between gap-2 text-sm">
              <span className="flex items-center gap-2"><input type="checkbox" className="h-4 w-4" checked={chosen.includes(c.key)} onChange={(x) => setChosen(x.target.checked ? [...chosen, c.key] : chosen.filter((k) => k !== c.key))} /> {c.name}</span>
              <span className="text-xs text-slate-600">{c.price ? money(c.price) : L('Free', 'مجانًا')}</span>
            </label>
          ))}
          {e.adultPrice >= 0 && <label className="flex items-center gap-2 text-sm">{L('Adults coming', 'كبار جايين')} <input className="h-8 w-16 rounded border border-slate-200 px-2" inputMode="numeric" value={adults} onChange={(x) => setAdults(Math.max(0, Math.min(6, Number(x.target.value) || 0)))} />{e.adultPrice ? <span className="text-xs text-slate-500">× {money(e.adultPrice)}</span> : null}</label>}
          {e.photoRule === 'ASK' && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={photos} onChange={(x) => setPhotos(x.target.checked)} /> {L('Photos of my child may be used (album / our pages)', 'موافق على تصوير ابني/بنتي واستخدام الصور (الألبوم / صفحاتنا)')}</label>}
          {needTerms && (
            <div className="space-y-1">
              {(e.terms.ar || e.terms.en) && <p className="max-h-28 overflow-y-auto whitespace-pre-line rounded bg-white p-2 text-xs text-slate-600">{L(e.terms.en || e.terms.ar || '', e.terms.ar || e.terms.en || '')}</p>}
              <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={terms} onChange={(x) => setTerms(x.target.checked)} /> {L('I agree to the event terms', 'موافق على شروط الفعالية')}{e.photoRule === 'TERMS' ? L(' (photos included)', ' (والتصوير منها)') : ''}</label>
            </div>
          )}
          <p className="text-xs text-slate-500">{L(`You can cancel until ${e.cancelHours} hours before; paid money goes back to your wallet.`, `تقدروا تلغوا لحد ${e.cancelHours} ساعة قبلها، والفلوس المدفوعة بترجع للمحفظة.`)}</p>
          <div className="flex items-center justify-between gap-2">
            <b className="text-sm">{total ? money(total) : L('Free', 'مجانًا')}</b>
            <span className="flex gap-2">
              <Button size="sm" variant="outline" onClick={() => setOpen(false)}>{L('Back', 'رجوع')}</Button>
              <Button size="sm" disabled={busy || !chosen.length || (needTerms && !terms)} onClick={book}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{full ? L('Join the waiting list', 'ادخل قائمة الانتظار') : L('Confirm', 'أكّد الحجز')}</Button>
            </span>
          </div>
        </div>
      )}
    </div>
  )
}
