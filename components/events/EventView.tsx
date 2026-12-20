'use client'

/**
 * Events batch 1 — one event for the team: the numbers (booked / waiting / came / money), the links (booking page,
 * calendar file), the door (scan or type a ticket), the bookings with attendance per day, pickup by code,
 * booking at the desk, and the actions (publish, edit, cancel the event, close it → stamps, certificates, team pay).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { browserLang, localizeMessage } from '@/lib/i18n/api-messages'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { ListEmpty } from '@/components/ui/list-empty'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { ArrowRight, Eye, LayoutTemplate, ListChecks, Megaphone, CalendarPlus, CheckCircle2, Copy, Loader2, Lock, Pencil, Printer, Plus, ScanLine, Send, Trash2, Users, XCircle } from 'lucide-react'
import { EventEditor, type EditorValue } from './EventEditor'
import { MarketingPanel } from './marketing/MarketingPanel'
import { POSTS } from '@/lib/events/marketing-rules'
import { ChildNoteDialog, GuestsPanel, type ChildNote } from './GuestsPanel'
import { BOOKING_TEXT, KIND_ICON, KIND_TEXT, PLACE_TEXT, SOURCE_TEXT, STATUS_TEXT, dayText, money } from './labels'

interface Day { id: string; date: string; start: string; end: string }
interface Person { id: string; kind: string; name: string; studentId: string | null; days: string[]; pickedUp: boolean; stamped: boolean; certificateId: string | null; passport: ChildNote }
interface Booking { id: string; ticket: string; status: string; source: string; channel: string | null; name: string; phone: string; total: number; paid: number; invoiceId: string | null; photoConsent: boolean | null; rating: number | null; ratingNote: string | null; people: Person[] }
interface Detail {
  event: Omit<EditorValue, 'days' | 'team'> & { id: string; slug: string; status: string; days: Day[]; closedAt: string | null; cancelReason: string | null; formId: string | null; inviteOnly?: boolean; managerName: string; plan: unknown[] | null; safety: unknown[] | null; safetyDoneAt: string | null; lessons: string | null; templateId: string | null; team: (EditorValue['team'][number] & { name: string })[] }
  money: { income: number; billed: number } | null
  ratings: { count: number; average: number | null; notes: { name: string; rating: number; note: string }[] }
  bookings: Booking[]
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })

type Part = 'BOOKINGS' | 'MARKETING' | 'GUESTS'
export function EventView({ id, onBack }: { id: string; onBack: () => void }) {
  useI18n()
  const qc = useQueryClient()
  const { can, role } = useMyPermissions()
  const key = ['event', id]
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Detail>(`/api/events/${id}`) })
  const [editing, setEditing] = useState(false)
  const [desk, setDesk] = useState(false)
  const [noteFor, setNoteFor] = useState<Person | null>(null)
  const [part, setPart] = useState<Part>(() => { const p = new URLSearchParams(window.location.search).get('part'); return p === 'MARKETING' || p === 'GUESTS' ? p : 'BOOKINGS' })
  const [ticket, setTicket] = useState('')
  const [filter, setFilter] = useState<'ALL' | 'CONFIRMED' | 'WAITING' | 'CANCELLED'>('ALL')
  const refresh = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['events'] }) }
  const act = useMutation({
    mutationFn: ({ url, body }: { url: string; body?: unknown }) => fetchApi<Record<string, unknown>>(url, { method: 'POST', body: body ? JSON.stringify(body) : undefined }),
    onSuccess: () => refresh(),
    onError: (e: Error) => notify.error(e.message),
  })

  if (isLoading || !data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const e = data.event
  const live = e.status === 'PUBLISHED'
  const ended = e.days[e.days.length - 1]?.date < today()
  const confirmed = data.bookings.filter((b) => b.status === 'CONFIRMED')
  const kids = confirmed.flatMap((b) => b.people.filter((p) => p.kind === 'CHILD'))
  const waiting = data.bookings.filter((b) => b.status === 'WAITING').flatMap((b) => b.people.filter((p) => p.kind === 'CHILD')).length
  const came = kids.filter((p) => p.days.length).length
  const origin = typeof window !== 'undefined' ? window.location.origin : ''
  const link = `${origin}/e/${e.slug}`
  const todayDay = e.days.find((d) => d.date === today())
  const tabs: Part[] = ['BOOKINGS', ...(!e.inviteOnly && e.status !== 'CANCELLED' ? ['MARKETING' as const] : []), ...(came > 0 && can('events', 'update') ? ['GUESTS' as const] : [])]
  const asked = new URLSearchParams(window.location.search).get('post')
  const post = POSTS.find((p) => p === asked) ?? null
  const shown = data.bookings.filter((b) => filter === 'ALL' || b.status === filter)

  const scan = async () => {
    if (!ticket.trim()) return
    // S1332: a student card (TN-QR-… or its /card/ link) = came + this event's passport stamp
    if (/(^|\/card\/)(tn|esa)-qr-/i.test(ticket.trim())) {
      try {
        const r = await fetchApi<{ student: string; already: boolean }>(`/api/events/${id}/stamp`, { method: 'POST', body: JSON.stringify({ code: ticket.trim() }) })
        notify.success(r.already ? L(`${r.student} has the stamp already`, `${r.student} واخد الختم بالفعل`) : L(`✓ ${r.student}: came + the event stamp`, `✓ ${r.student}: حضر + ختم الفعالية`))
        setTicket('')
        refresh()
      } catch (err) { notify.error(err instanceof Error ? err.message : String(err)) }
      return
    }
    try {
      const r = await fetchApi<{ name: string; people: { name: string }[]; unpaid: number }>('/api/events/checkin', { method: 'POST', body: JSON.stringify({ ticket }) })
      notify.success(`✓ ${r.name}: ${r.people.map((p) => p.name).join('، ')}`)
      if (r.unpaid > 0) notify.error(L(`Not paid yet: ${r.unpaid} EGP`, `لسه مادفعوش: ${r.unpaid} ج`))
      setTicket('')
      refresh()
    } catch (err) { notify.error(err instanceof Error ? err.message : String(err)) }
  }

  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm text-indigo-700"><ArrowRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /> {L('All events', 'كل الفعاليات')}</button>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{KIND_ICON[e.kind]} {KIND_TEXT()[e.kind]} · {PLACE_TEXT()[e.placeKind]}</p>
            <h2 className="text-lg font-bold text-slate-900">{L(e.titleEn, e.titleAr)}</h2>
            {e.inviteOnly && <p className="text-xs font-semibold text-violet-700">{L('Invite only — a waiting-list workshop (answers and invites are on the waiting-list page)', 'بالدعوة بس — ورشة قائمة الانتظار (الدعوات والردود في صفحة قائمة الانتظار)')}</p>}
            <p className="text-sm text-slate-600">{e.days.map((d) => `${dayText(d.date)} ${d.start}–${d.end}`).join(' · ')}</p>
            {e.managerName && <p className="text-xs text-slate-500">{L('Manager', 'المسؤول')}: {e.managerName}</p>}
            {e.cancelReason && <p className="text-xs text-rose-700">{L('Cancelled', 'اتلغت')}: {e.cancelReason === 'WAITING_WORKSHOP_CANCELLED' ? L('the waiting-list workshop was cancelled', 'ورشة قايمة الانتظار اتلغت') : localizeMessage(e.cancelReason, browserLang())}</p>}
          </div>
          <StatusPill status={e.status === 'PUBLISHED' ? 'ACTIVE' : e.status === 'DRAFT' ? 'PENDING' : e.status === 'DONE' ? 'DONE' : 'CANCELLED'}>{STATUS_TEXT()[e.status]}</StatusPill>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Num label={L('Booked children', 'أطفال حاجزين')} value={`${kids.length}${e.maxSeats ? ` / ${e.maxSeats}` : ''}`} />
          <Num label={L('Waiting list', 'قائمة الانتظار')} value={String(waiting)} />
          <Num label={L('Came', 'حضروا')} value={String(came)} />
          {data.money && <Num label={L('Money in', 'الفلوس اللي دخلت')} value={money(data.money.income)} />}
        </div>
        {data.ratings.count > 0 && (
          <div className="mt-3 rounded-xl bg-amber-50 p-3 text-sm">
            <p className="font-medium text-amber-900">{L(`Families' rating: ${data.ratings.average} / 5 (${data.ratings.count})`, `تقييم العيلات: ${data.ratings.average} / 5 (${data.ratings.count})`)}</p>
            {data.ratings.notes.map((n, i) => <p key={i} className="mt-1 text-xs text-slate-700"><b>{n.name}</b> ({n.rating}/5): {n.note}</p>)}
          </div>
        )}
        {e.status === 'DONE' && <Lessons id={id} initial={e.lessons} editable={can('events', 'update')} onSaved={refresh} />}
        <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&>*]:h-10 [&>*]:justify-start [&>*]:rounded-lg [&>*]:px-3 [&>*]:text-sm [&>*]:font-medium sm:[&>*]:h-9">
          {e.status === 'DRAFT' && can('events', 'update') && <Button size="sm" onClick={async () => { if (await ask(L('Publish it? Families will see it and the booking link opens.', 'تنشرها؟ العيلات هتشوفها ولينك الحجز هيفتح.'))) act.mutate({ url: `/api/events/${id}/publish` }) }}><Send className="me-1 h-4 w-4" /> {L('Publish', 'انشر')}</Button>}
          {(e.status === 'DRAFT' || live) && can('events', 'update') && role !== 'TEACHER' && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="me-1 h-4 w-4" /> {L('Edit', 'عدّل')}</Button>}
          {live && <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(link); notify.success(L('Booking link copied', 'لينك الحجز اتنسخ')) }}><Copy className="me-1 h-4 w-4" /> {L('Copy the booking link', 'انسخ لينك الحجز')}</Button>}
          {live && can('events', 'update') && <Button size="sm" variant="outline" onClick={async () => { if (await ask(L('Tell the families whose children fit this event (age and place)? Once per event.', 'تبلّغ العيلات اللي أولادهم مناسبين للفعالية (السن والمكان)؟ مرة واحدة بس لكل فعالية.'))) act.mutate({ url: `/api/events/${id}/invite` }, { onSuccess: (r) => notify.success(`${L(`Sent to the families of ${r.children} children`, `اتبعت لعيلات ${r.children} طفل`)}${r.skipped ? L(` · ${r.skipped} families got enough messages this week`, ` · ${r.skipped} عيلة وصلها كفاية الأسبوع ده`) : ''}`) }) }}><Megaphone className="me-1 h-4 w-4" /> {L('Tell the families', 'بلّغ العيلات')}</Button>}
          {live && <a href={`/api/public/events/${e.slug}/ics`} className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><CalendarPlus className="me-1 h-4 w-4" /> {L('Calendar file', 'ملف التقويم')}</a>}
          {live && can('events', 'create') && <Button size="sm" variant="outline" onClick={() => setDesk(true)}><Plus className="me-1 h-4 w-4" /> {L('Book at the desk', 'احجز من المكتب')}</Button>}
          {live && ended && can('events', 'approve') && <Button size="sm" onClick={async () => { if (await ask(L('Close the event? Stamps and certificates go to every child who came, and the team pay is recorded. This cannot be undone.', 'تقفل الفعالية؟ الأختام والشهادات هتروح لكل طفل حضر، وأجر الفريق هيتسجل. ده مايترجعش.'))) act.mutate({ url: `/api/events/${id}/close` }, { onSuccess: (r) => notify.success(L(`Closed: ${r.stamps} stamps, ${r.certificates} certificates`, `اتقفلت: ${r.stamps} ختم، ${r.certificates} شهادة`)) }) }}><Lock className="me-1 h-4 w-4" /> {L('Close the event', 'اقفل الفعالية')}</Button>}
          {e.status === 'DRAFT' && <a href={`/e/${e.slug}?preview=1`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><Eye className="me-1 h-4 w-4" /> {L('Preview as families see it', 'معاينة زي ما العيلات هتشوفها')}</a>}
          {!!(e.plan?.length || e.safety?.length) && e.status !== 'CANCELLED' && <a href={`/dashboard/events/run?id=${id}`} className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><ListChecks className="me-1 h-4 w-4" /> {L('Run sheet of the day', 'جدول اليوم')}{e.safety?.length && !e.safetyDoneAt ? ' ⚠️' : ''}</a>}
          {(live || e.status === 'DONE') && can('events', 'update') && <a href={`/reports/event-prints/${id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><Printer className="me-1 h-4 w-4" /> {L('Print everything', 'اطبع كل حاجة')}</a>}
          {(live || e.status === 'DONE') && can('events', 'create') && <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/events/${id}/save-template` }, { onSuccess: () => notify.success(L('Saved as a draft template (Templates tab)', 'اتحفظت كقالب مسودة (تاب القوالب)')) })}><LayoutTemplate className="me-1 h-4 w-4" /> {L('Save as a template', 'احفظها كقالب')}</Button>}
          {(e.status === 'DRAFT' || live) && can('events', 'delete') && <Button size="sm" variant="outline" className="text-rose-700" onClick={async () => { const reason = await askText(L('Why is it cancelled? Families are told and paid money goes back to their wallet.', 'ليه اتلغت؟ العيلات هتتبلّغ والفلوس المدفوعة هترجع للمحفظة.')); if (reason && reason.trim().length >= 3) act.mutate({ url: `/api/events/${id}/cancel`, body: { reason } }) }}><XCircle className="me-1 h-4 w-4" /> {L('Cancel the event', 'الغي الفعالية')}</Button>}
        </div>
      </section>

      {live && todayDay && can('events', 'update') && (
        <section className="rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
          <p className="mb-2 flex items-center gap-1 text-sm font-semibold text-emerald-900"><ScanLine className="h-4 w-4" /> {L('The door', 'الباب')}</p>
          <div className="flex gap-2">
            <Input dir="ltr" autoFocus value={ticket} onChange={(x) => setTicket(x.target.value)} onKeyDown={(x) => x.key === 'Enter' && scan()} placeholder={L('Scan the ticket, or a student card (stamp)', 'امسح التذكرة، أو كارنيه الطالب (للختم)')} />
            <Button onClick={scan}>{L('Check in', 'سجّل دخول')}</Button>
          </div>
        </section>
      )}

      {tabs.length > 1 && (
        <div role="tablist" className="grid grid-flow-col auto-cols-fr gap-1 rounded-xl bg-slate-100 p-1 text-sm">
          {tabs.map((x) => <button key={x} type="button" role="tab" aria-selected={part === x} onClick={() => setPart(x)} className={`min-h-10 rounded-lg font-semibold ${part === x ? 'border border-indigo-300 bg-white text-indigo-800 shadow-sm' : 'border border-transparent text-slate-600'}`}>{x === 'BOOKINGS' ? L('Bookings', 'الحجوزات') : x === 'MARKETING' ? L('Marketing', 'التسويق') : L('Passports', 'الباسبورات')}</button>)}
        </div>
      )}
      {part === 'GUESTS' && came > 0 ? <GuestsPanel eventId={id} cards /> : part === 'MARKETING' && tabs.includes('MARKETING') ? <MarketingPanel id={id} post={post} /> : <section className="space-y-2">
        <div className="flex flex-wrap gap-1.5">
          {(['ALL', 'CONFIRMED', 'WAITING', 'CANCELLED'] as const).map((f) => (
            <button key={f} type="button" onClick={() => setFilter(f)} className={`rounded-full border px-3 py-1 text-xs ${filter === f ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>
              {f === 'ALL' ? L('All', 'الكل') : BOOKING_TEXT()[f]} ({f === 'ALL' ? data.bookings.length : data.bookings.filter((b) => b.status === f).length})
            </button>
          ))}
        </div>
        {!shown.length && <ListEmpty icon={Users} title={L('No bookings yet', 'مفيش حجوزات لسه')} hint={live ? L('Share the booking link, or book at the desk.', 'ابعت لينك الحجز، أو احجز من المكتب.') : L('Publish the event to open booking.', 'انشر الفعالية علشان الحجز يفتح.')} />}
        {shown.map((b) => (
          <div key={b.id} className="rounded-2xl border border-slate-200 bg-white p-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="min-w-0">
                <b className="text-slate-900">{b.name}</b> <span dir="ltr" className="text-xs text-slate-500">{b.phone}</span>{b.rating != null && <span className="ms-1 text-xs text-amber-700">★ {b.rating}</span>}
                <p className="text-xs text-slate-500">{SOURCE_TEXT()[b.source] ?? b.source} · EV-{b.ticket}{b.photoConsent === false ? ` · ${L('no photos', 'من غير تصوير')}` : ''}</p>
              </div>
              <div className="flex flex-col items-end gap-1 text-xs">
                <StatusPill status={b.status}>{BOOKING_TEXT()[b.status]}</StatusPill>
                {b.total > 0 && <span className={b.paid >= b.total ? 'text-emerald-700' : 'text-amber-700'}>{money(b.paid)} / {money(b.total)}</span>}
              </div>
            </div>
            <ul className="mt-2 space-y-1">
              {b.people.map((p) => (
                <li key={p.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-sm">
                  <span>{p.kind === 'ADULT' ? '🧑 ' : '🧒 '}{p.name}{p.stamped ? ' · 🎖️' : ''}{p.pickedUp ? ` · ${L('picked up', 'اتسلّم')}` : ''}</span>
                  {b.status === 'CONFIRMED' && (
                    <span className="flex flex-wrap items-center gap-2">
                      {p.kind === 'CHILD' && p.days.length > 0 && can('events', 'update') && <button type="button" onClick={() => setNoteFor(p)} className="min-h-8 rounded-lg border border-indigo-200 bg-white px-2 text-xs font-semibold text-indigo-700">{p.passport.note || p.passport.hasVideo ? L('✓ A word to him', '✓ كلمة ليه') : L('A word to him', 'كلمة ليه')}</button>}
                      {e.days.map((d) => (
                        <label key={d.id} className="flex items-center gap-1 text-xs">
                          <input type="checkbox" className="h-4 w-4" disabled={!can('events', 'update') || e.status !== 'PUBLISHED' || d.date > today()} checked={p.days.includes(d.id)}
                            onChange={(x) => act.mutate({ url: '/api/events/attendance', body: { attendeeId: p.id, dayId: d.id, came: x.target.checked } })} />
                          {e.days.length > 1 ? dayText(d.date) : L('Came', 'حضر')}
                        </label>
                      ))}
                    </span>
                  )}
                </li>
              ))}
            </ul>
            {b.status !== 'CANCELLED' && e.status === 'PUBLISHED' && (
              <div className="mt-2 flex flex-wrap gap-2">
                {b.status === 'CONFIRMED' && todayDay && can('events', 'update') && b.people.some((p) => p.kind === 'CHILD' && !p.pickedUp) && (
                  <Button size="sm" variant="outline" onClick={async () => { const code = await askText(L('The pickup code the family has', 'كود الاستلام اللي مع العيلة')); if (code) act.mutate({ url: `/api/event-bookings/${b.id}/pickup`, body: { code } }, { onSuccess: () => notify.success(L('Handed over ✓', 'اتسلّم ✓')) }) }}>
                    <CheckCircle2 className="me-1 h-4 w-4" /> {L('Hand over', 'سلّم الأطفال')}
                  </Button>
                )}
                {can('events', 'delete') && <Button size="sm" variant="ghost" className="text-rose-700" onClick={async () => { if (await ask(L('Cancel this booking? Paid money goes back to the family wallet.', 'تلغي الحجز ده؟ الفلوس المدفوعة هترجع لمحفظة العيلة.'))) act.mutate({ url: `/api/event-bookings/${b.id}/cancel` }) }}><Trash2 className="me-1 h-4 w-4" /> {L('Cancel booking', 'الغي الحجز')}</Button>}
              </div>
            )}
          </div>
        ))}
      </section>}

      {noteFor && <ChildNoteDialog eventId={id} attendeeId={noteFor.id} name={noteFor.name} initial={noteFor.passport} onClose={() => setNoteFor(null)} onSaved={refresh} />}
      {editing && <EventEditor open initial={{ ...e, descriptionEn: e.descriptionEn ?? '', descriptionAr: e.descriptionAr ?? '', address: e.address ?? '', onlineUrl: e.onlineUrl ?? '', termsEn: e.termsEn ?? '', termsAr: e.termsAr ?? '', days: e.days.map((d) => ({ date: d.date, start: d.start, end: d.end })), team: e.team.map((t) => ({ userId: t.userId, role: t.role, payMode: t.payMode, payAmount: t.payAmount })) }} eventId={id} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh() }} />}
      {desk && <DeskBooking eventId={id} onClose={() => setDesk(false)} onDone={() => { setDesk(false); refresh() }} />}
    </div>
  )
}

function Num({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{label}</p><p className="text-base font-bold text-slate-900">{value}</p></div>
}

interface Child { firstName: string; dob: string; gender: 'MALE' | 'FEMALE' }
function DeskBooking({ eventId, onClose, onDone }: { eventId: string; onClose: () => void; onDone: () => void }) {
  const [phone, setPhone] = useState('')
  const [firstName, setFirst] = useState('')
  const [lastName, setLast] = useState('')
  const [children, setChildren] = useState<Child[]>([{ firstName: '', dob: '', gender: 'MALE' }])
  const [adults, setAdults] = useState(0)
  const [photo, setPhoto] = useState(true)
  const [busy, setBusy] = useState(false)
  const save = async () => {
    setBusy(true)
    try {
      const r = await fetchApi<{ status: string; ticket: string }>(`/api/events/${eventId}/bookings`, { method: 'POST', body: JSON.stringify({ phone, firstName, lastName, children, adults, photoConsent: photo }) })
      notify.success(r.status === 'WAITING' ? L('Full: added to the waiting list', 'كاملة: اتضافوا لقائمة الانتظار') : L(`Booked · ticket EV-${r.ticket}`, `اتحجز · التذكرة EV-${r.ticket}`))
      onDone()
    } catch (e) { notify.error(e instanceof Error ? e.message : String(e)) } finally { setBusy(false) }
  }
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-w-lg">
        <DialogHeader><DialogTitle>{L('Book at the desk', 'احجز من المكتب')}</DialogTitle></DialogHeader>
        <div className="space-y-2">
          <Input dir="ltr" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder={L('Parent mobile', 'موبايل ولي الأمر')} />
          <div className="grid grid-cols-2 gap-2">
            <Input value={firstName} onChange={(e) => setFirst(e.target.value)} placeholder={L('Parent first name', 'اسم ولي الأمر')} />
            <Input value={lastName} onChange={(e) => setLast(e.target.value)} placeholder={L('Family name', 'اسم العيلة')} />
          </div>
          <p className="text-xs text-slate-500">{L('A mobile that already has an account books on that family (same child = same name + birth date).', 'موبايل عليه حساب بيحجز على العيلة دي (نفس الطفل = نفس الاسم + تاريخ الميلاد).')}</p>
          {children.map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_9rem_auto_auto] items-center gap-2">
              <Input value={c.firstName} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, firstName: e.target.value } : x)))} placeholder={L('Child name', 'اسم الطفل')} />
              <Input type="date" value={c.dob} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, dob: e.target.value } : x)))} />
              <select className="h-10 rounded-lg border border-slate-200 px-2 text-sm" value={c.gender} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, gender: e.target.value as Child['gender'] } : x)))}><option value="MALE">{L('Boy', 'ولد')}</option><option value="FEMALE">{L('Girl', 'بنت')}</option></select>
              <Button variant="ghost" size="icon" aria-label={L('Remove', 'شيل')} disabled={children.length === 1} onClick={() => setChildren(children.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button variant="outline" size="sm" onClick={() => setChildren([...children, { firstName: '', dob: '', gender: 'MALE' }])}><Plus className="me-1 h-4 w-4" /> {L('Another child', 'طفل كمان')}</Button>
          <label className="flex items-center gap-2 text-sm">{L('Adults coming', 'كبار جايين')} <Input className="w-20" inputMode="numeric" value={adults} onChange={(e) => setAdults(Math.max(0, Math.min(6, Number(e.target.value) || 0)))} /></label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={photo} onChange={(e) => setPhoto(e.target.checked)} /> {L('The family agrees to photos', 'العيلة موافقة على التصوير')}</label>
        </div>
        <div className="mt-3 flex justify-end gap-2">
          <Button variant="outline" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button>
          <Button onClick={save} disabled={busy || !phone || !firstName}>{busy && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Book', 'احجز')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/** S1242 «what we learned»: written after the event, shown on its template next time. */
function Lessons({ id, initial, editable, onSaved }: { id: string; initial: string | null; editable: boolean; onSaved: () => void }) {
  const [text, setText] = useState(initial ?? '')
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/events/${id}/lessons`, { method: 'POST', body: JSON.stringify({ text }) }),
    onSuccess: () => { notify.success(L('Saved for next time', 'اتحفظت للمرة الجاية')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className="mt-3 space-y-2 rounded-xl bg-sky-50 p-3">
      <p className="text-sm font-medium text-sky-900">{L('What did we learn? (shown on the template next time)', 'اتعلّمنا إيه؟ (هتظهر في القالب المرة الجاية)')}</p>
      <textarea value={text} disabled={!editable} onChange={(x) => setText(x.target.value)} rows={2} maxLength={2000} className="w-full rounded-lg border border-slate-200 bg-white p-2 text-sm" />
      {editable && <Button size="sm" variant="outline" disabled={save.isPending || text.trim().length < 3 || text === (initial ?? '')} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>}
    </div>
  )
}
