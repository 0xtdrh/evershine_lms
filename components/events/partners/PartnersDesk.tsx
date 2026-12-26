'use client'

/**
 * Events batch 4 — Events › Partners: what waits for an answer first (proposals S1235, new partners S1250), then the partners we
 * worked with (S1249), the places directory (S1246) and the sponsor packages (S1244).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarCheck, ChevronDown, Copy, Link2, Loader2, MapPin, Pencil, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { browserLang } from '@/lib/i18n/api-messages'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { StatusPill } from '@/components/ui/status-pill'
import { EVENT_PARTNER_ROLES, type EventPartnerRole, type FreeTime, type SponsorPack } from '@/lib/events/partner-rules'
import { dayText, money } from '../labels'
import { roleText } from './PartnersPanel'

type Two = { en: string; ar: string }
interface Proposal { id: string; partner: string; partnerId: string; phone: string | null; campusId: string | null; template: Two | null; title: string; date: string | null; children: number | null; idea: string | null; status: string; reply: string | null; eventId: string | null }
interface Invite { id: string; name: string; roles: EventPartnerRole[]; status: string; data: { name: string; contactName: string; phone: string; email?: string | null; address?: string | null; note?: string | null } | null; hasLogo: boolean; event: Two | null; partnerId: string | null }
interface Why { sign: '+' | '-' | '·'; en: string; ar: string }
interface Rank { id: string; name: string; logo: string | null; events: number; coming: number; brought: number; score: number | null; why: Why[] }
interface Desk { proposals: Proposal[]; invites: Invite[]; ranking: Rank[]; packs: SponsorPack[] | null; reportPhotos?: boolean | null; boss: boolean }
interface Venue { id: string; name: string; kind: string; address: string | null; eventSeats: number | null; eventTools: string | null; freeTimes: FreeTime[]; events: number }

const card = 'space-y-3 rounded-2xl border border-slate-200 bg-white p-4'
const lab = 'mb-1 block text-xs font-medium text-slate-600'
const sel = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'

export function PartnersDesk({ onOpen }: { onOpen: (eventId: string) => void }) {
  useI18n()
  const qc = useQueryClient()
  const key = ['event-partners-desk']
  const { data: d, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Desk>('/api/events/partners') })
  const { data: venues } = useQuery({ queryKey: ['event-venues'], queryFn: () => fetchApi<Venue[]>('/api/events/venues') })
  const [accept, setAccept] = useState<Proposal | null>(null)
  const [inviting, setInviting] = useState(false)
  const run = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi<{ eventId?: string | null; partnerId?: string | null; joined?: boolean }>('/api/events/partners', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (r) => { setAccept(null); qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['events'] }); notify.success(r.joined ? L('Joined to the partner we already have with this name', 'اتضاف للشريك الموجود عندنا بنفس الاسم') : L('Done', 'تمام')); if (r.eventId) onOpen(r.eventId) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  if (!d) return <p className="text-sm text-rose-700">{(error as Error)?.message}</p>
  const news = d.proposals.filter((p) => p.status === 'NEW'), filled = d.invites.filter((i) => i.status === 'FILLED')
  const old = d.proposals.filter((p) => p.status !== 'NEW'), sent = d.invites.filter((i) => i.status !== 'FILLED')
  return (
    <div className="space-y-3">
      <section className={card}>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold text-slate-900">{L('Waiting for your answer', 'مستني ردك')} ({news.length + filled.length})</h2>
          <Button size="sm" variant="outline" className="h-10" onClick={() => setInviting(true)}><Link2 className="me-1 h-4 w-4" /> {L('A link for a new partner', 'لينك لشريك جديد')}</Button>
        </div>
        {!news.length && !filled.length && <p className="text-sm text-slate-500">{L('Nothing waits. Partners propose events from their portal.', 'مفيش حاجة مستنية. الشركا بيقترحوا فعاليات من بوابتهم.')}</p>}
        {news.map((p) => (
          <div key={p.id} className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm">
            <p><b>{p.partner}</b> {L('proposes', 'بيقترح')}: <b>{p.title}</b>{p.template ? ` (${L(p.template.en, p.template.ar)})` : ''}</p>
            <p className="text-xs text-slate-600">{[p.date && dayText(p.date), p.children && L(`${p.children} children`, arCount(p.children, AR_NOUN.child))].filter(Boolean).join(' · ')} {p.phone && <a dir="ltr" href={`tel:${p.phone}`} className="text-indigo-700 underline">{p.phone}</a>}</p>
            {p.idea && <p className="whitespace-pre-line text-slate-700">{p.idea}</p>}
            {d.boss && <div className="flex gap-2"><Button size="sm" onClick={() => setAccept(p)}><CalendarCheck className="me-1 h-4 w-4" /> {L('Agree', 'موافق')}</Button><Button size="sm" variant="outline" disabled={run.isPending} onClick={async () => { const reply = await askText(L('Why not now? They read this.', 'ليه مش دلوقتي؟ هما هيقروا الكلام ده.'), { min: 3 }); if (reply) run.mutate({ action: 'DECIDE_PROPOSAL', id: p.id, accept: false, reply }) }}>{L('Not now', 'مش دلوقتي')}</Button></div>}
          </div>
        ))}
        {filled.map((i) => (
          <div key={i.id} className="space-y-1 rounded-xl bg-amber-50 p-3 text-sm">
            <p>🆕 <b>{i.data?.name ?? i.name}</b> · {i.roles.map(roleText).join(' · ')}{i.event ? ` · ${L(i.event.en, i.event.ar)}` : ''}</p>
            {i.data && <p className="text-xs text-slate-600">{i.data.contactName} · <a dir="ltr" href={`tel:${i.data.phone}`} className="text-indigo-700 underline">{i.data.phone}</a>{i.data.email ? ` · ${i.data.email}` : ''}{i.data.address ? ` · ${i.data.address}` : ''}{i.hasLogo ? ` · ${L('with a logo', 'معاه لوجو')}` : ''}</p>}
            {i.data?.note && <p className="text-slate-700">{i.data.note}</p>}
            {d.boss && <div className="flex gap-2 pt-1"><Button size="sm" disabled={run.isPending} onClick={() => run.mutate({ action: 'DECIDE_INVITE', id: i.id, accept: true })}>{L('Add as a partner', 'ضيفه كشريك')}</Button><Button size="sm" variant="outline" disabled={run.isPending} onClick={async () => { if (await ask(L('Refuse this new partner?', 'ترفض الشريك ده؟'), { danger: true })) run.mutate({ action: 'DECIDE_INVITE', id: i.id, accept: false }) }}>{L('Refuse', 'ارفض')}</Button></div>}
          </div>
        ))}
        {!d.boss && news.length + filled.length > 0 && <p className="text-xs text-slate-500">{L('A manager answers.', 'المسؤول هو اللي بيرد.')}</p>}
        {old.length + sent.length > 0 && (
          <details className="text-sm"><summary className="min-h-10 cursor-pointer py-2 text-indigo-700">{L('Answered before', 'اترد عليه قبل كده')} ({old.length + sent.length})</summary>
            <ul className="space-y-1">
              {old.map((p) => <li key={p.id} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><span>{p.partner}: {p.eventId ? <button type="button" className="text-indigo-700 underline" onClick={() => onOpen(p.eventId!)}>{p.title}</button> : p.title}{p.reply ? ` — ${p.reply}` : ''}</span><StatusPill status={p.status === 'ACCEPTED' ? 'DONE' : 'CANCELLED'}>{p.status === 'ACCEPTED' ? L('Agreed', 'اتوافق') : L('Not now', 'مش دلوقتي')}</StatusPill></li>)}
              {sent.map((i) => <li key={i.id} className="flex items-start justify-between gap-2 rounded-lg bg-slate-50 px-3 py-2"><span>🔗 {i.partnerId ? <a href={`/dashboard/partners/${i.partnerId}?tab=events`} className="text-indigo-700 underline">{i.name}</a> : i.name}</span><StatusPill status={i.status === 'ACCEPTED' ? 'DONE' : i.status === 'OPEN' ? 'PENDING' : 'CANCELLED'}>{i.status === 'ACCEPTED' ? L('Added', 'اتضاف') : i.status === 'OPEN' ? L('Link sent', 'اللينك اتبعت') : i.status === 'EXPIRED' ? L('Link ended', 'اللينك انتهى') : L('Refused', 'اترفض')}</StatusPill></li>)}
            </ul>
          </details>
        )}
      </section>

      <section className={card}>
        <h2 className="font-semibold text-slate-900">{L('Who we worked with', 'اشتغلنا مع مين')}</h2>
        {!d.ranking.length && <p className="text-sm text-slate-500">{L('Open an event › Partners to add the first one.', 'افتح فعالية › تاب «الشركا» وضيف أول واحد.')}</p>}
        {d.ranking.map((r) => (
          <a key={r.id} href={`/dashboard/partners/${r.id}?tab=events`} className="flex items-center justify-between gap-3 rounded-xl bg-slate-50 px-3 py-2 text-sm hover:bg-indigo-50">
            <span className="min-w-0"><b className="block truncate text-slate-900">{r.name}</b><span className="text-xs text-slate-500">{L(`${r.events} events done`, `${r.events} فعالية خلصت`)}{r.coming ? L(` · ${r.coming} coming`, ` · ${r.coming} جاية`) : ''} · {L(`brought ${r.brought}`, `جاب ${arCount(r.brought, AR_NOUN.child)}`)}</span>{r.why.length > 0 && <span className="mt-0.5 block text-[11px] text-slate-500">{r.why.map((w) => `${w.sign === '·' ? '' : w.sign + ' '}${L(w.en, w.ar)}`).join(' · ')}</span>}</span>
            <span className={`shrink-0 text-lg font-bold ${r.score === null ? 'text-slate-400' : r.score >= 75 ? 'text-emerald-700' : r.score >= 50 ? 'text-amber-700' : 'text-rose-700'}`}>{r.score ?? '—'}</span>
          </a>
        ))}
        {d.ranking.length > 0 && <p className="text-xs text-slate-500">{L('The score (0–100) = our rating after each event, less late payments and cancelled events. Partners never see it.', 'الدرجة (0–100) = تقييمنا بعد كل فعالية، ناقص الدفع المتأخر والفعاليات اللي اتلغت. الشريك مش بيشوفها.')}</p>}
      </section>

      <Venues list={venues ?? []} />
      {d.packs && <Packs packs={d.packs} onSaved={() => qc.invalidateQueries({ queryKey: key })} />}
      {d.reportPhotos != null && <ReportPhotos on={d.reportPhotos} onSaved={() => qc.invalidateQueries({ queryKey: key })} />}

      {accept && <AcceptDialog p={accept} venues={venues ?? []} busy={run.isPending} onClose={() => setAccept(null)} onSend={(v) => run.mutate({ action: 'DECIDE_PROPOSAL', id: accept.id, accept: true, ...v })} />}
      {inviting && <InviteDialog onClose={() => { setInviting(false); qc.invalidateQueries({ queryKey: key }) }} />}
    </div>
  )
}

function AcceptDialog({ p, venues, busy, onClose, onSend }: { p: Proposal; venues: Venue[]; busy: boolean; onClose: () => void; onSend: (v: Record<string, unknown>) => void }) {
  const [v, setV] = useState({ date: p.date ?? '', start: '17:00', end: '19:00', campusId: p.campusId ?? '', address: '', reply: '' })
  const set = (x: Partial<typeof v>) => setV({ ...v, ...x })
  const ready = v.date && v.start && v.end > v.start && (v.campusId || v.address.trim())
  // S1398: free days and times at the chosen place
  const { data: sug } = useQuery({ queryKey: ['event-proposal-times', p.id, v.campusId], queryFn: () => fetchApi<{ minutes: number; times: { date: string; start: string; end: string }[] }>(`/api/events/partners?times=${p.id}&campusId=${encodeURIComponent(v.campusId)}`) })
  const dm = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(browserLang() === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { weekday: 'short', day: 'numeric', month: 'numeric', timeZone: 'UTC' })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{p.title}</DialogTitle></DialogHeader>
        {sug && sug.times.length > 0 && <div className="space-y-1">
          <span className={lab}>{L(v.campusId ? 'Free at this place (no groups, no other event)' : 'Suggested times', v.campusId ? 'فاضي في المكان ده (من غير جروبات ولا فعالية تانية)' : 'مواعيد مقترحة')}</span>
          <div className="flex flex-wrap gap-1.5">{sug.times.map((x) => { const on = v.date === x.date && v.start === x.start; return <button key={`${x.date}${x.start}`} type="button" onClick={() => set({ date: x.date, start: x.start, end: x.end })} className={`rounded-full border px-2.5 py-1 text-xs ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 text-slate-700 hover:border-indigo-300'}`}>{dm(x.date)} · {x.start}</button> })}</div>
        </div>}
        <div className="grid grid-cols-2 gap-2">
          <div className="col-span-2"><span className={lab}>{L('Day', 'اليوم')}</span><DateInput value={v.date} onChange={(e) => set({ date: e.target.value })} /></div>
          <label className="block"><span className={lab}>{L('From', 'من')}</span><Input type="time" className="h-11" value={v.start} onChange={(e) => set({ start: e.target.value })} /></label>
          <label className="block"><span className={lab}>{L('To', 'لحد')}</span><Input type="time" className="h-11" value={v.end} onChange={(e) => set({ end: e.target.value })} /></label>
          <label className="col-span-2 block"><span className={lab}>{L('Where', 'فين')}</span><select className={sel} value={v.campusId} onChange={(e) => set({ campusId: e.target.value })}><option value="">{L('Another address', 'عنوان تاني')}</option>{venues.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          {!v.campusId && <label className="col-span-2 block"><span className={lab}>{L('Address', 'العنوان')}</span><Input className="h-11" value={v.address} maxLength={300} onChange={(e) => set({ address: e.target.value })} /></label>}
          <label className="col-span-2 block"><span className={lab}>{L('A word to the partner (optional)', 'كلمة للشريك (اختياري)')}</span><Textarea rows={2} maxLength={500} value={v.reply} onChange={(e) => set({ reply: e.target.value })} /></label>
        </div>
        <p className="text-xs text-slate-500">{L('This makes a draft event with the partner in it. Nothing is published until you press «Publish».', 'بتتعمل فعالية مسودة والشريك جواها. مفيش حاجة بتتنشر غير لما تدوس «انشر».')}</p>
        <div className="flex justify-end"><Button disabled={busy || !ready} onClick={() => onSend({ ...v, campusId: v.campusId || null, address: v.campusId ? null : v.address, reply: v.reply || null })}>{L('Agree and make it', 'وافق واعملها')}</Button></div>
      </DialogContent>
    </Dialog>
  )
}

export function InviteDialog({ eventId, onClose }: { eventId?: string; onClose: () => void }) {
  const [name, setName] = useState('')
  const [roles, setRoles] = useState<EventPartnerRole[]>(['SPONSOR'])
  const [link, setLink] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const make = async () => {
    setBusy(true)
    try { setLink((await fetchApi<{ link: string }>('/api/events/partners', { method: 'POST', body: JSON.stringify({ action: 'INVITE', name, roles, eventId: eventId ?? null }) })).link) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const text = link && L(`Hello, this is TechNova. Please fill ${name}'s details and logo here: ${link}`, `أهلًا، معاكم TechNova. من فضلكم اكتبوا بيانات ${name} وارفعوا اللوجو من هنا: ${link}`)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{L('A link for a new partner', 'لينك لشريك جديد')}</DialogTitle></DialogHeader>
        {!link ? (
          <div className="space-y-3">
            <p className="text-sm text-slate-600">{L('They write their own details and logo; you look at it and agree. No place and no contract needed.', 'هو بيكتب بياناته ويرفع اللوجو، وإنت بتراجع وتوافق. من غير مكان ولا عقد.')}</p>
            <label className="block"><span className={lab}>{L('Their name', 'اسمه')}</span><Input className="h-11" value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder={L('A restaurant, a shop, a page…', 'مطعم، محل، صفحة…')} /></label>
            <div className="flex flex-wrap gap-1.5">{EVENT_PARTNER_ROLES.map((r) => { const on = roles.includes(r); return <button key={r} type="button" aria-pressed={on} onClick={() => setRoles(on ? roles.filter((x) => x !== r) : [...roles, r])} className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>{roleText(r)}</button> })}</div>
            <div className="flex justify-end"><Button disabled={busy || name.trim().length < 2 || !roles.length} onClick={make}>{L('Make the link', 'اعمل اللينك')}</Button></div>
          </div>
        ) : (
          <div className="space-y-3">
            <p dir="ltr" className="break-all rounded-xl bg-slate-50 p-3 text-sm">{link}</p>
            <p className="text-xs text-slate-500">{L('One use, works for 14 days. It is shown only now, so send it before you close.', 'بيتستخدم مرة واحدة وشغال 14 يوم. بيظهر دلوقتي بس، فابعته قبل ما تقفل.')}</p>
            <div className="flex gap-2"><Button onClick={() => { navigator.clipboard?.writeText(link); notify.success(L('Copied', 'اتنسخ')) }}><Copy className="me-1 h-4 w-4" /> {L('Copy', 'انسخ')}</Button><a href={`https://wa.me/?text=${encodeURIComponent(text!)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md border border-slate-200 px-3 text-sm">WhatsApp</a></div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

// ── places (S1246) ──────────────────────────────────────────────────────────

function Venues({ list }: { list: Venue[] }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [edit, setEdit] = useState<Venue | null>(null)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try { qc.setQueryData(['event-venues'], await fetchApi<Venue[]>('/api/events/venues', { method: 'PUT', body: JSON.stringify({ campusId: edit!.id, eventSeats: edit!.eventSeats, eventTools: edit!.eventTools || null, freeTimes: edit!.freeTimes }) })); setEdit(null); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const time = (i: number, p: Partial<FreeTime>) => setEdit({ ...edit!, freeTimes: edit!.freeTimes.map((x, j) => (j === i ? { ...x, ...p } : x)) })
  return (
    <section className={card}>
      <h2 className="font-semibold text-slate-900">{L('Places for events', 'دليل الأماكن')}</h2>
      {!list.length && <p className="text-sm text-slate-500">{L('No places yet.', 'مفيش أماكن لسه.')}</p>}
      {list.map((v) => (
        <div key={v.id} className="flex items-start justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
          <span className="min-w-0">
            <b className="text-slate-900">{v.name}</b> <span className="text-xs text-slate-500">{v.kind === 'PARTNER' ? L('partner', 'شريك') : L('ours', 'بتاعنا')}</span>
            <span className="block text-xs text-slate-600">{[v.eventSeats ? L(`${v.eventSeats} children`, arCount(v.eventSeats, AR_NOUN.child)) : L('size not written', 'العدد مش مكتوب'), v.eventTools, v.events ? L(`${v.events} events`, `${v.events} فعالية`) : ''].filter(Boolean).join(' · ')}</span>
            {v.freeTimes.length > 0 && <span className="block text-xs text-slate-600">🕒 {v.freeTimes.map((f) => `${dayName(f.day)} ${f.from}–${f.to}`).join(' · ')}</span>}
          </span>
          <span className="flex shrink-0">
            {v.address && <a aria-label={L('Map', 'الخريطة')} href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.address)}`} target="_blank" rel="noreferrer" className="inline-flex h-10 w-10 items-center justify-center text-indigo-700"><MapPin className="h-4 w-4" /></a>}
            {can('events', 'update') && <Button size="icon" variant="ghost" aria-label={L('Edit', 'عدّل')} onClick={() => setEdit(v)}><Pencil className="h-4 w-4" /></Button>}
          </span>
        </div>
      ))}
      <Dialog open={!!edit} onOpenChange={(o) => !o && setEdit(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-md">
          <DialogHeader><DialogTitle>{edit?.name}</DialogTitle></DialogHeader>
          {edit && <div className="space-y-3">
            <label className="block"><span className={lab}>{L('How many children it holds', 'بيشيل كام طفل')}</span><Input className="h-11" inputMode="numeric" value={edit.eventSeats ?? ''} onChange={(e) => setEdit({ ...edit, eventSeats: Number(e.target.value.replace(/\D/g, '')) || null })} /></label>
            <label className="block"><span className={lab}>{L('What is in it', 'فيه إيه')}</span><Input className="h-11" maxLength={500} value={edit.eventTools ?? ''} onChange={(e) => setEdit({ ...edit, eventTools: e.target.value })} placeholder={L('Tables, a screen, internet, shade', 'ترابيزات، شاشة، نت، مكان ضل')} /></label>
            <div><span className={lab}>{L('When it is free', 'فاضي إمتى')}</span>
              {edit.freeTimes.map((f, i) => (
                <div key={i} className="mb-2 grid grid-cols-[minmax(0,1fr)_auto_auto_auto] items-center gap-1">
                  <select aria-label={L('Day', 'اليوم')} className={sel} value={f.day} onChange={(e) => time(i, { day: Number(e.target.value) })}>{[0, 1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{dayName(n)}</option>)}</select>
                  <Input aria-label={L('From', 'من')} type="time" className="h-11" value={f.from} onChange={(e) => time(i, { from: e.target.value })} /><Input aria-label={L('To', 'لحد')} type="time" className="h-11" value={f.to} onChange={(e) => time(i, { to: e.target.value })} />
                  <Button size="icon" variant="ghost" aria-label={L('Remove', 'شيل')} onClick={() => setEdit({ ...edit, freeTimes: edit.freeTimes.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4" /></Button>
                </div>
              ))}
              <Button size="sm" variant="outline" onClick={() => setEdit({ ...edit, freeTimes: [...edit.freeTimes, { day: 5, from: '10:00', to: '14:00' }] })}><Plus className="me-1 h-4 w-4" /> {L('Add a time', 'ضيف ميعاد')}</Button>
            </div>
            <div className="flex justify-end"><Button disabled={busy || edit.freeTimes.some((f) => !f.from || f.to <= f.from)} onClick={save}>{L('Save', 'احفظ')}</Button></div>
          </div>}
        </DialogContent>
      </Dialog>
    </section>
  )
}

// ── sponsor packages (S1244) ────────────────────────────────────────────────

function Packs({ packs, onSaved }: { packs: SponsorPack[]; onSaved: () => void }) {
  const [open, setOpen] = useState(false)
  const [edit, setEdit] = useState<SponsorPack[] | null>(null)
  const [busy, setBusy] = useState(false)
  const l = edit ?? packs
  const set = (i: number, p: Partial<SponsorPack>) => setEdit(l.map((x, j) => (j === i ? { ...x, ...p } : x)))
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/partners', { method: 'PUT', body: JSON.stringify({ packs: l.map((p) => ({ ...p, benefits: p.benefits.map((b) => b.trim()).filter(Boolean) })) }) }); setEdit(null); onSaved(); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className={card}>
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-10 w-full items-center justify-between gap-2 text-start"><span><b className="text-slate-900">{L('Sponsor packages', 'باقات الرعاية')}</b><span className="block text-xs text-slate-500">{packs.map((p) => `${L(p.en || p.ar, p.ar)}: ${p.amount ? money(p.amount) : L('no price yet', 'لسه من غير سعر')}`).join(' · ')}</span></span><ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} /></button>
      {open && <>
        {l.map((p, i) => (
          <div key={p.key} className="space-y-2 rounded-xl bg-slate-50 p-3">
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_1fr_7rem_auto] sm:items-end">
              <label className="block"><span className={lab}>{L('Name (Arabic)', 'الاسم (عربي)')}</span><Input dir="rtl" className="bg-white" maxLength={60} value={p.ar} onChange={(e) => set(i, { ar: e.target.value })} /></label>
              <label className="block"><span className={lab}>{L('Name (English)', 'الاسم (إنجليزي)')}</span><Input dir="ltr" className="bg-white" maxLength={60} value={p.en} onChange={(e) => set(i, { en: e.target.value })} /></label>
              <label className="block"><span className={lab}>{L('Price (EGP)', 'السعر (جنيه)')}</span><Input inputMode="decimal" className="bg-white" value={p.amount || ''} placeholder="0" onChange={(e) => set(i, { amount: Math.max(0, Number(e.target.value) || 0) })} /></label>
              <Button type="button" size="icon" variant="ghost" aria-label={L('Remove', 'شيل')} onClick={() => setEdit(l.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
            <label className="block"><span className={lab}>{L('What they get (one per line; each becomes a task)', 'هياخد إيه (كل سطر حاجة، وبتبقى مهمة)')}</span><Textarea className="bg-white" rows={Math.max(2, p.benefits.length)} value={p.benefits.join('\n')} onChange={(e) => set(i, { benefits: e.target.value.split('\n').slice(0, 12) })} /></label>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          {l.length < 8 && <Button size="sm" variant="outline" onClick={() => setEdit([...l, { key: Math.random().toString(36).slice(2, 10).replace(/[^a-z0-9]/g, 'x'), ar: '', en: '', amount: 0, benefits: [] }])}><Plus className="me-1 h-4 w-4" /> {L('Add a package', 'ضيف باقة')}</Button>}
          {edit && <Button size="sm" disabled={busy || l.some((p) => !p.ar.trim())} onClick={save}>{L('Save', 'احفظ')}</Button>}
        </div>
        <p className="text-xs text-slate-500">{L('A change counts for new sponsors; whoever already has a package keeps what was agreed.', 'التغيير بيتحسب للرعاة الجداد؛ اللي معاه باقة بيفضل على اللي اتفقنا عليه.')}</p>
      </>}
    </section>
  )
}

/** owner 21/12: children's photos in the sponsor report — off until a manager opens it; even then only children whose families agreed. */
function ReportPhotos({ on, onSaved }: { on: boolean; onSaved: () => void }) {
  const [busy, setBusy] = useState(false)
  const flip = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/partners', { method: 'PUT', body: JSON.stringify({ reportPhotos: !on }) }); onSaved(); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className={card}>
      <label className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" checked={on} disabled={busy} onChange={() => void flip()} /> <b className="text-slate-900">{L('Children\'s photos in the partner report', 'صور الأطفال في تقرير الشريك')}</b></label>
      <p className="text-xs text-slate-600">{L('Even when on: only children whose families agreed to photos, and only the ones you tick in the report.', 'حتى لو مفتوحة: صور الأطفال اللي عيلتهم وافقت على التصوير بس، واللي إنت تعلّم عليها في التقرير.')}</p>
    </section>
  )
}
