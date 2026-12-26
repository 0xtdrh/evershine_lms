'use client'

/** Events batch 5 — the family's side: ask for a robotics birthday (S1193), «would he like to help us?» (S1198), the yes for a trip. */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { Cake, Copy, HandHeart } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { birthdayPrice } from '@/lib/events/special-rules'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusPill } from '@/components/ui/status-pill'
import { money } from '../labels'

type Two = { en: string; ar: string }
export interface Parties {
  packs: { id: string; title: Two; text: Two; kids: number; minutes: number; price: number }[]; extraChild: number; from: string; people: { key: string; memberId: string | null; studentId: string | null; name: string }[]
  mine: { id: string; title: Two; when: Two; asked: boolean; pack: string | null; amount: number; link: string | null; guests: number; seats: number | null; invoice: { id: string; total: number; paid: number } | null }[]
}
export interface VolunteerAsk { id: string; child: string; title: Two; when: Two; task: string | null; status: 'ASKED' | 'YES' | 'NO' }
const lab = 'mb-1 block text-xs font-medium text-slate-600'

export function MyParties({ p, onChanged }: { p: Parties; onChanged: () => void }) {
  const [asking, setAsking] = useState(false)
  if (!p.packs.length && !p.mine.length) return null
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-1 text-sm font-semibold text-slate-800"><Cake className="h-4 w-4" /> {L('Robotics birthday', 'عيد ميلاد روبوتيكس')}</h2>
      {p.mine.map((m) => (
        <div key={m.id} className="space-y-1 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-start justify-between gap-2"><b className="text-slate-900">{L(m.title.en, m.title.ar)}</b><StatusPill status={m.asked ? 'PENDING' : 'CONFIRMED'}>{m.asked ? L('We will call you', 'هنكلّمكم نأكّد') : L('Agreed', 'اتأكدت')}</StatusPill></div>
          <p className="text-xs text-slate-600">{L(m.when.en, m.when.ar)}{m.pack ? ` · ${m.pack}` : ''} · {money(m.amount)}</p>
          {m.link && <>
            <p className="text-xs text-slate-600">{L(`${m.guests} of ${m.seats ?? '…'} guests said they come`, `${m.guests} من ${m.seats ?? '…'} معازيم أكّدوا`)}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button size="sm" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}${m.link}`); notify.success(L('Copied: send it to the guests', 'اتنسخ: ابعته للمعازيم')) }}><Copy className="me-1 h-4 w-4" /> {L('Copy the guests’ link', 'انسخ لينك المعازيم')}</Button>
              <a className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm" target="_blank" rel="noreferrer" href={`https://wa.me/?text=${encodeURIComponent(`${L(m.title.en, m.title.ar)} 🎂 ${L(m.when.en, m.when.ar)}\n${typeof window === 'undefined' ? '' : window.location.origin}${m.link}`)}`}>{L('Send on WhatsApp', 'ابعت على واتساب')}</a>
              {m.invoice && m.invoice.paid < m.invoice.total && <a href={`/dashboard/fees?pay=${m.invoice.id}`} className="inline-flex h-9 items-center rounded-lg border border-amber-300 bg-amber-50 px-3 text-sm font-semibold text-amber-800">{L(`Pay ${money(m.invoice.total - m.invoice.paid)}`, `ادفع ${money(m.invoice.total - m.invoice.paid)}`)}</a>}
            </div>
          </>}
        </div>
      ))}
      {p.packs.length > 0 && !p.mine.some((m) => m.asked) && (
        <button type="button" onClick={() => setAsking(true)} className="flex w-full items-center gap-3 rounded-2xl border border-pink-200 bg-pink-50 p-3 text-start">
          <span className="text-3xl">🎂</span><span className="min-w-0"><b className="block text-sm text-pink-900">{L('A birthday with robots at TechNova', 'عيد ميلاد بالروبوتات في TechNova')}</b><span className="text-xs text-pink-800">{L(`From ${money(Math.min(...p.packs.map((x) => x.price)))}. Choose a day and we call you.`, `من ${money(Math.min(...p.packs.map((x) => x.price)))}. اختاروا اليوم وهنكلّمكم.`)}</span></span>
        </button>
      )}
      {asking && <AskParty p={p} onClose={() => setAsking(false)} onDone={() => { setAsking(false); onChanged() }} />}
    </section>
  )
}

function AskParty({ p, onClose, onDone }: { p: Parties; onClose: () => void; onDone: () => void }) {
  const [v, setV] = useState({ child: p.people[0]?.key ?? '', packId: p.packs[0].id, date: p.from, start: '17:00', guests: String(p.packs[0].kids), note: '' })
  const pack = p.packs.find((x) => x.id === v.packId)!
  const guests = Math.max(1, Math.min(200, Math.floor(Number(v.guests) || 1)))
  const child = p.people.find((x) => x.key === v.child)
  const send = useMutation({
    mutationFn: () => fetchApi('/api/guardian-portal/events/party', { method: 'POST', body: JSON.stringify({ packId: v.packId, memberId: child?.memberId ?? null, studentId: child?.studentId ?? null, date: v.date, start: v.start, guests, note: v.note || null }) }),
    onSuccess: () => { notify.success(L('Sent! We call you to agree.', 'وصلنا! هنكلّمكم نأكّد.')); onDone() }, onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{L('Ask for a birthday', 'اطلبوا عيد ميلاد')}</DialogTitle></DialogHeader>
        <div className="flex flex-wrap gap-1.5">{p.people.map((x) => <button key={x.key} type="button" aria-pressed={v.child === x.key} onClick={() => setV({ ...v, child: x.key })} className={`min-h-10 rounded-full border px-4 text-sm ${v.child === x.key ? 'border-pink-400 bg-pink-50 font-semibold text-pink-900' : 'border-slate-200 bg-white'}`}>{x.name}</button>)}</div>
        <div className="space-y-1.5">{p.packs.map((x) => (
          <button key={x.id} type="button" aria-pressed={v.packId === x.id} onClick={() => setV({ ...v, packId: x.id, guests: String(x.kids) })} className={`block w-full rounded-xl border p-3 text-start text-sm ${v.packId === x.id ? 'border-pink-400 bg-pink-50' : 'border-slate-200 bg-white'}`}>
            <span className="flex justify-between gap-2"><b>{L(x.title.en, x.title.ar)}</b><b>{money(x.price)}</b></span>
            <span className="block text-xs text-slate-600">{L(`${x.kids} children · ${x.minutes} minutes`, `${arCount(x.kids, AR_NOUN.child)} · ${arCount(x.minutes, AR_NOUN.minute)}`)}</span>{x.text.ar && <span className="block text-xs text-slate-600">{L(x.text.en, x.text.ar)}</span>}
          </button>
        ))}</div>
        <div className="grid grid-cols-2 gap-2">
          <div><span className={lab}>{L('Day', 'اليوم')}</span><DateInput value={v.date} min={p.from} onChange={(e) => setV({ ...v, date: e.target.value })} /></div>
          <label className="block"><span className={lab}>{L('Starts at', 'تبدأ الساعة')}</span><Input type="time" value={v.start} onChange={(e) => setV({ ...v, start: e.target.value })} /></label>
          <label className="block"><span className={lab}>{L('How many children', 'كام طفل')}</span><Input inputMode="numeric" value={v.guests} onChange={(e) => setV({ ...v, guests: e.target.value })} /></label>
          <label className="block"><span className={lab}>{L('Anything else?', 'حاجة تانية؟')}</span><Input value={v.note} maxLength={400} onChange={(e) => setV({ ...v, note: e.target.value })} /></label>
        </div>
        <div className="flex items-center justify-between gap-2"><span className="text-sm"><b>{money(birthdayPrice(pack, guests, p.extraChild))}</b><span className="block text-xs text-slate-500">{L('You pay after we agree', 'الدفع بعد ما نأكّد')}</span></span><Button disabled={send.isPending || !child || !v.date || !v.start} onClick={() => send.mutate()}>{L('Send the request', 'ابعت الطلب')}</Button></div>
      </DialogContent>
    </Dialog>
  )
}

export function VolunteerAsks({ rows, onChanged }: { rows: VolunteerAsk[]; onChanged: () => void }) {
  const send = useMutation({ mutationFn: (b: { id: string; yes: boolean }) => fetchApi('/api/guardian-portal/events/volunteer', { method: 'POST', body: JSON.stringify(b) }), onSuccess: () => { notify.success(L('Thank you!', 'شكرًا!')); onChanged() }, onError: (e: Error) => notify.error(e.message) })
  return <>{rows.filter((r) => r.status !== 'NO').map((r) => (
    <div key={r.id} className="space-y-2 rounded-2xl border border-teal-200 bg-teal-50 p-3 text-sm">
      <p className="flex items-start gap-2 text-teal-900"><HandHeart className="mt-0.5 h-4 w-4 shrink-0" /><span><b>{r.status === 'YES' ? L(`${r.child} is helping us`, `${r.child} هيساعدنا`) : L(`Would ${r.child} like to help us?`, `${r.child} يحب يساعدنا؟`)}</b><span className="block text-xs">{L(r.title.en, r.title.ar)} · {L(r.when.en, r.when.ar)}{r.task ? ` · ${r.task}` : ''}</span><span className="block text-xs">{L('He gets a stamp and a volunteer certificate with his hours.', 'بياخد ختم وشهادة متطوّع بعدد ساعاته.')}</span></span></p>
      <div className="flex gap-2">{r.status === 'ASKED' && <Button size="sm" disabled={send.isPending} onClick={() => send.mutate({ id: r.id, yes: true })}>{L('Yes, he will come', 'أيوه، هييجي')}</Button>}<Button size="sm" variant="outline" disabled={send.isPending} onClick={() => send.mutate({ id: r.id, yes: false })}>{L('Not this time', 'مش المرة دي')}</Button></div>
    </div>
  ))}</>
}

/** A seat made at the desk or from the waiting list: the parent still has to approve the trip. */
export function PermissionBox({ id, onDone }: { id: string; onDone: () => void }) {
  const [ok, setOk] = useState(false)
  const [phone, setPhone] = useState('')
  const send = useMutation({ mutationFn: () => fetchApi(`/api/guardian-portal/events/bookings/${id}/permission`, { method: 'POST', body: JSON.stringify({ emergency: phone }) }), onSuccess: () => { notify.success(L('Approved', 'اتوافق عليها')); onDone() }, onError: (e: Error) => notify.error(e.message) })
  return (
    <div className="space-y-2 rounded-xl border border-amber-300 bg-amber-50 p-2">
      <p className="text-sm font-semibold text-amber-900">{L('The trip needs your approval', 'الرحلة محتاجة موافقتكم')}</p>
      <PermissionFields ok={ok} setOk={setOk} phone={phone} setPhone={setPhone} />
      <Button size="sm" disabled={!ok || phone.trim().length < 8 || send.isPending} onClick={() => send.mutate()}>{L('Approve', 'موافق')}</Button>
    </div>
  )
}
export function PermissionFields({ ok, setOk, phone, setPhone }: { ok: boolean; setOk: (v: boolean) => void; phone: string; setPhone: (v: string) => void }) {
  return (
    <div className="space-y-2">
      <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={ok} onChange={(e) => setOk(e.target.checked)} /> {L('I am the parent and I allow my child to go on this trip with TechNova', 'أنا ولي الأمر وبوافق إن ابني/بنتي يطلع الرحلة دي مع TechNova')}</label>
      <Input dir="ltr" inputMode="tel" className="bg-white" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={L('A number to call in an emergency', 'رقم نكلّمه في الطوارئ')} />
    </div>
  )
}
