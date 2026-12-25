'use client'

/**
 * Events batch 1 — one event for the team: the numbers (booked / waiting / came / money), the links (booking page,
 * calendar file), the door (scan or type a ticket), the bookings with attendance per day, pickup by code,
 * booking at the desk, and the actions (publish, edit, cancel the event, close it → stamps, certificates, team pay).
 */
import { GoPanel } from './GoPanel'
import { Fragment, useState, type ReactNode } from 'react'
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
import { ArrowRight, ChevronDown, Eye, LayoutTemplate, ListChecks, Megaphone, CalendarPlus, CheckCircle2, Copy, Loader2, Lock, Pencil, Printer, Plus, Send, Trash2, Users, XCircle } from 'lucide-react'
import { CloseDialog } from './CloseDialog'
import { DoorPanel } from './DoorPanel'
import { EventEditor, type EditorValue } from './EventEditor'
import { MarketingPanel } from './marketing/MarketingPanel'
import { POSTS } from '@/lib/events/marketing-rules'
import { onDay, picksDays, type Shipping } from '@/lib/events/special-rules'
import { MoneyPanel } from './special/MoneyPanel'
import { PartnersPanel } from './partners/PartnersPanel'
import { CrewPanel } from './special/CrewPanel'
import { SecondDate } from './special/SecondDate'
import { ChildNoteDialog, GuestsPanel, type ChildNote } from './GuestsPanel'
import { BOOKING_TEXT, KIND_ICON, KIND_TEXT, PLACE_TEXT, SHIP_TEXT, SOURCE_TEXT, STATUS_TEXT, dayText, money } from './labels'

type Day = EditorValue['days'][number] & { id: string }
interface DayWeather { date: string; maxC: number; windKmh: number; rainMm: number; alerts: string[] }
interface Person { id: string; kind: string; name: string; studentId: string | null; days: string[]; /** the days he is booked on (null = all) */ booked: string[] | null; pickedUp: boolean; stamped: boolean; certificateId: string | null; passport: ChildNote }
interface Booking { id: string; ticket: string; status: string; source: string; channel: string | null; name: string; phone: string; total: number; paid: number; invoiceId: string | null; photoConsent: boolean | null; rating: number | null; ratingNote: string | null; grant: boolean; permissionBy: string | null; emergency: string | null; shipping: Shipping | null; people: Person[] }
interface Detail {
  event: Omit<EditorValue, 'days' | 'team'> & { id: string; slug: string; status: string; days: Day[]; closedAt: string | null; cancelReason: string | null; formId: string | null; inviteOnly?: boolean; managerName: string; plan: unknown[] | null; safety: unknown[] | null; safetyDoneAt: string | null; lessons: string | null; templateId: string | null; weather: { days: DayWeather[] } | null; team: (EditorValue['team'][number] & { name: string })[] }
  money: { income: number; billed: number } | null
  ratings: { count: number; average: number | null; notes: { name: string; rating: number; note: string }[] }
  bookings: Booking[]
}

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Africa/Cairo' })

type Part = 'BOOKINGS' | 'MONEY' | 'PARTNERS' | 'CREW' | 'MARKETING' | 'GUESTS' | 'GO'
const PARTS: Part[] = ['BOOKINGS', 'MONEY', 'PARTNERS', 'CREW', 'MARKETING', 'GUESTS', 'GO']
const PART_TEXT = (): Record<Part, string> => ({ BOOKINGS: L('Bookings', 'الحجوزات'), MONEY: L('Money', 'الفلوس'), PARTNERS: L('Partners', 'الشركا'), CREW: L('Day & team', 'اليوم والفريق'), MARKETING: L('Marketing', 'التسويق'), GUESTS: L('Passports', 'الباسبورات') , GO: L('Continue in a group', 'كمّل في جروب') })
const ALERT_TEXT = (): Record<string, string> => ({ HEAT: L('very hot', 'حر شديد'), WIND: L('strong wind', 'هوا شديد'), RAIN: L('rain', 'مطر') })
export function EventView({ id, onBack }: { id: string; onBack: () => void }) {
  useI18n()
  const qc = useQueryClient()
  const { can, role } = useMyPermissions()
  const key = ['event', id]
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Detail>(`/api/events/${id}`) })
  const [editing, setEditing] = useState(false)
  const [desk, setDesk] = useState(false)
  const [noteFor, setNoteFor] = useState<Person | null>(null)
  const [part, setPart] = useState<Part>(() => { const p = new URLSearchParams(window.location.search).get('part') as Part | null; return p && PARTS.includes(p) ? p : 'BOOKINGS' })
  const [second, setSecond] = useState(false)
  const [more, setMore] = useState(false)
  const [closing, setClosing] = useState(false)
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
  const isPrivate = !!e.host, trip = e.kind === 'TRIP' && e.trip?.permission !== false
  const office = role !== 'TEACHER'
  const tabs: Part[] = ['BOOKINGS', ...(!e.inviteOnly && office && (can('fees', 'read') || isPrivate) ? ['MONEY' as const] : []), ...(!e.inviteOnly && office ? ['PARTNERS' as const] : []), ...(!e.inviteOnly && e.status !== 'DRAFT' && can('events', 'update') ? ['CREW' as const] : []), ...(!e.inviteOnly && !isPrivate && e.status !== 'CANCELLED' ? ['MARKETING' as const] : []), ...(came > 0 && can('events', 'update') ? ['GUESTS' as const] : []), ...(!e.inviteOnly && !isPrivate && e.status !== 'CANCELLED' && can('events', 'update') ? ['GO' as const] : [])]
  const asked = new URLSearchParams(window.location.search).get('post')
  const post = POSTS.find((p) => p === asked) ?? null
  const shown = data.bookings.filter((b) => filter === 'ALL' || b.status === filter)

  // S1385: on a phone the two buttons of this moment are shown and the rest open with «more», so the bookings are on the screen
  const actions: Record<string, ReactNode> = {
    host: e.status === 'DRAFT' && isPrivate && office && can('events', 'update') && <Button size="sm" onClick={() => setPart('MONEY')}><Send className="me-1 h-4 w-4" /> {L('Agree and invoice', 'أكّد وطلّع الفاتورة')}</Button>,
    publish: e.status === 'DRAFT' && !isPrivate && can('events', 'update') && <Button size="sm" onClick={async () => { if (await ask(L('Publish it? Families will see it and the booking link opens.', 'تنشرها؟ العيلات هتشوفها ولينك الحجز هيفتح.'))) act.mutate({ url: `/api/events/${id}/publish` }) }}><Send className="me-1 h-4 w-4" /> {L('Publish', 'انشر')}</Button>,
    edit: (e.status === 'DRAFT' || live) && can('events', 'update') && role !== 'TEACHER' && <Button size="sm" variant="outline" onClick={() => setEditing(true)}><Pencil className="me-1 h-4 w-4" /> {L('Edit', 'عدّل')}</Button>,
    copy: live && <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(link); notify.success(L('Booking link copied', 'لينك الحجز اتنسخ')) }}><Copy className="me-1 h-4 w-4" /> {L('Copy the booking link', 'انسخ لينك الحجز')}</Button>,
    invite: live && !isPrivate && can('events', 'update') && <Button size="sm" variant="outline" onClick={async () => { if (await ask(L('Tell the families whose children fit this event (age and place)? Once per event.', 'تبلّغ العيلات اللي أولادهم مناسبين للفعالية (السن والمكان)؟ مرة واحدة بس لكل فعالية.'))) act.mutate({ url: `/api/events/${id}/invite` }, { onSuccess: (r) => notify.success(`${L(`Sent to the families of ${r.children} children`, `اتبعت لعيلات ${r.children} طفل`)}${r.skipped ? L(` · ${r.skipped} families got enough messages this week`, ` · ${r.skipped} عيلة وصلها كفاية الأسبوع ده`) : ''}`) }) }}><Megaphone className="me-1 h-4 w-4" /> {L('Tell the families', 'بلّغ العيلات')}</Button>,
    calendar: live && <a href={`/api/public/events/${e.slug}/ics`} className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><CalendarPlus className="me-1 h-4 w-4" /> {L('Calendar file', 'ملف التقويم')}</a>,
    desk: live && can('events', 'create') && <Button size="sm" variant="outline" onClick={() => setDesk(true)}><Plus className="me-1 h-4 w-4" /> {L('Book at the desk', 'احجز من المكتب')}</Button>,
    second: !e.inviteOnly && !isPrivate && (live || e.status === 'DONE') && office && can('events', 'create') && <Button size="sm" variant="outline" onClick={() => setSecond(true)}><CalendarPlus className="me-1 h-4 w-4" /> {L('A second date', 'ميعاد تاني')}</Button>,
    close: live && ended && can('events', 'approve') && <Button size="sm" onClick={() => setClosing(true)}><Lock className="me-1 h-4 w-4" /> {L('Close the event', 'اقفل الفعالية')}</Button>,
    preview: e.status === 'DRAFT' && <a href={`/e/${e.slug}?preview=1`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><Eye className="me-1 h-4 w-4" /> {L('Preview as families see it', 'معاينة زي ما العيلات هتشوفها')}</a>,
    run: !!(e.plan?.length || e.safety?.length || e.days.some((d) => d.plan?.pieces.length)) && e.status !== 'CANCELLED' && <a href={`/dashboard/events/run?id=${id}`} className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><ListChecks className="me-1 h-4 w-4" /> {L('Run sheet of the day', 'جدول اليوم')}{e.safety?.length && !e.safetyDoneAt ? ' ⚠️' : ''}</a>,
    print: (live || e.status === 'DONE') && can('events', 'update') && <a href={`/reports/event-prints/${id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><Printer className="me-1 h-4 w-4" /> {L('Print everything', 'اطبع كل حاجة')}</a>,
    template: (live || e.status === 'DONE') && can('events', 'create') && <Button size="sm" variant="outline" onClick={() => act.mutate({ url: `/api/events/${id}/save-template` }, { onSuccess: () => notify.success(L('Saved as a draft template (Templates tab)', 'اتحفظت كقالب مسودة (تاب القوالب)')) })}><LayoutTemplate className="me-1 h-4 w-4" /> {L('Save as a template', 'احفظها كقالب')}</Button>,
    cancel: (e.status === 'DRAFT' || live) && can('events', 'delete') && <Button size="sm" variant="outline" className="text-rose-700" onClick={async () => { const reason = await askText(L('Why is it cancelled? Families are told and paid money goes back to their wallet.', 'ليه اتلغت؟ العيلات هتتبلّغ والفلوس المدفوعة هترجع للمحفظة.')); if (reason && reason.trim().length >= 3) act.mutate({ url: `/api/events/${id}/cancel`, body: { reason } }) }}><XCircle className="me-1 h-4 w-4" /> {L('Cancel the event', 'الغي الفعالية')}</Button>,
  }
  const first = (e.status === 'DRAFT' ? ['host', 'publish', 'edit', 'preview'] : live && ended ? ['close', 'print'] : live && todayDay ? ['run', 'desk', 'copy'] : live ? ['copy', 'desk', 'run'] : ['print', 'template']).filter((k) => actions[k]).slice(0, 2)
  const rest = Object.keys(actions).filter((k) => actions[k] && !first.includes(k))

  return (
    <div className="space-y-3">
      <button type="button" onClick={onBack} className="flex items-center gap-1 text-sm text-indigo-700"><ArrowRight className="h-4 w-4 rtl:rotate-0 ltr:rotate-180" /> {L('All events', 'كل الفعاليات')}</button>

      {/* on the day the door comes first: on a phone its answer is seen without scrolling */}
      {live && todayDay && can('events', 'update') && <DoorPanel eventId={id} seesMoney={can('fees', 'read')} onScanned={refresh} />}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-xs text-slate-500">{KIND_ICON[e.kind]} {KIND_TEXT()[e.kind]} · {PLACE_TEXT()[e.placeKind]}{isPrivate ? ` · ${L('private', 'خاصة')}` : ''}{e.lang === 'EN' ? ' · EN' : ''}</p>
            <h2 className="text-lg font-bold text-slate-900">{L(e.titleEn, e.titleAr)}</h2>
            {e.inviteOnly && <p className="text-xs font-semibold text-violet-700">{L('Invite only — a waiting-list workshop (answers and invites are on the waiting-list page)', 'بالدعوة بس — ورشة قائمة الانتظار (الدعوات والردود في صفحة قائمة الانتظار)')}</p>}
            <p className="text-sm text-slate-600">{e.days.map((d) => `${d.isShow ? '🎤 ' : ''}${dayText(d.date)} ${d.start}–${d.end}`).join(' · ')}</p>
            {live && (e.weather?.days ?? []).filter((w) => w.date >= today()).map((w) => <p key={w.date} className={`text-xs ${w.alerts.length ? 'font-semibold text-rose-700' : 'text-slate-500'}`}>{w.alerts.length ? '⚠️' : '🌤️'} {dayText(w.date)}: {w.maxC}° · {L('wind', 'هوا')} {w.windKmh} {L('km/h', 'كم/س')}{w.alerts.length ? ` · ${w.alerts.map((a) => ALERT_TEXT()[a]).join(L(', ', '، '))}. ${L('Look at plan B', 'راجعوا الخطة البديلة')}` : ''}</p>)}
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
        {first.length + rest.length > 0 && (
          <div className="mt-3 grid grid-cols-2 gap-2 sm:flex sm:flex-wrap [&_:is(a,button)]:h-10 [&_:is(a,button)]:justify-start [&_:is(a,button)]:rounded-lg [&_:is(a,button)]:px-3 [&_:is(a,button)]:text-sm [&_:is(a,button)]:font-medium sm:[&_:is(a,button)]:h-9">
            {first.map((k) => <Fragment key={k}>{actions[k]}</Fragment>)}
            {rest.length > 1 && <Button size="sm" variant="ghost" aria-expanded={more} className="col-span-2 !justify-center sm:hidden" onClick={() => setMore(!more)}><ChevronDown className={`me-1 h-4 w-4 transition-transform ${more ? 'rotate-180' : ''}`} /> {more ? L('Less', 'أقل') : L('More', 'المزيد')}</Button>}
            <div className={more || rest.length < 2 ? 'contents' : 'hidden sm:contents'}>{rest.map((k) => <Fragment key={k}>{actions[k]}</Fragment>)}</div>
          </div>
        )}
      </section>

      {tabs.length > 1 && (
        <div role="tablist" className="flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm">
          {tabs.map((x) => <button key={x} type="button" role="tab" aria-selected={part === x} onClick={() => setPart(x)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-2 font-semibold ${part === x ? 'border border-indigo-300 bg-white text-indigo-800 shadow-sm' : 'border border-transparent text-slate-600'}`}>{PART_TEXT()[x]}</button>)}
        </div>
      )}
      {part === 'MONEY' && tabs.includes('MONEY') ? <MoneyPanel id={id} open={e.status === 'DRAFT' || live} hasBookings={data.bookings.some((b) => b.status !== 'CANCELLED')} seesMoney={can('fees', 'read')} mayEdit={can('events', 'update')} onChanged={refresh} />
        : part === 'PARTNERS' && tabs.includes('PARTNERS') ? <PartnersPanel id={id} price={Number(e.prices.find((p) => p.who === 'CHILD')?.amount ?? 0)} onChanged={refresh} />
        : part === 'CREW' && tabs.includes('CREW') ? <CrewPanel id={id} live={live} started={e.days[0].date <= today()} boss={office} kids={kids} />
        : part === 'GO' && tabs.includes('GO') ? <GoPanel id={id} />
        : part === 'GUESTS' && came > 0 ? <GuestsPanel eventId={id} cards /> : part === 'MARKETING' && tabs.includes('MARKETING') ? <MarketingPanel id={id} post={post} /> : <section className="space-y-2">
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
                <p className="text-xs text-slate-500">{SOURCE_TEXT()[b.source] ?? b.source} · EV-{b.ticket}{b.photoConsent === false ? ` · ${L('no photos', 'من غير تصوير')}` : ''}{b.grant ? ` · 🎓 ${L('scholarship', 'منحة')}` : ''}</p>
                {trip && b.status !== 'CANCELLED' && (b.permissionBy ? <p className="text-xs text-emerald-700">✓ {L('Trip approved by', 'وافق على الرحلة')}: {b.permissionBy}{b.emergency && <> · {L('emergency', 'طوارئ')} <a dir="ltr" href={`tel:${b.emergency}`} className="underline">{b.emergency}</a></>}</p> : <p className="text-xs font-semibold text-rose-700">{L('The parent has not approved the trip yet', 'ولي الأمر لسه ماوافقش على الرحلة')}</p>)}
                {b.shipping && b.status !== 'CANCELLED' && <p className="text-xs text-slate-600">📦 {SHIP_TEXT()[b.shipping.state]}: {b.shipping.address}{b.shipping.ref ? ` (${b.shipping.ref})` : ''}</p>}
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
                      {e.days.filter((d) => onDay(p.booked, d.date)).map((d) => (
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
                  <Button size="sm" variant="outline" onClick={async () => { const code = await askText(L('The pickup code the family has', 'كود الاستلام اللي مع العيلة')); if (code) act.mutate({ url: `/api/event-bookings/${b.id}/pickup`, body: { code } }, { onSuccess: () => notify.success(L('Handed over ✓', 'اتسلّم ✓')), onError: async (err) => { if ((err as { code?: string }).code === 'BLOCKED' && (await ask(L('Is the person here someone ELSE from the family (not the parent who must not collect)?', 'اللي واقف قدامك حد تاني من أهله، مش ولي الأمر الممنوع؟'), { danger: true }))) act.mutate({ url: `/api/event-bookings/${b.id}/pickup`, body: { code, notHim: true } }, { onSuccess: () => notify.success(L('Handed over ✓', 'اتسلّم ✓')) }) } }) }}>
                    <CheckCircle2 className="me-1 h-4 w-4" /> {L('Hand over', 'سلّم الأطفال')}
                  </Button>
                )}
                {b.shipping && b.status === 'CONFIRMED' && b.shipping.state !== 'ARRIVED' && can('events', 'update') && <Button size="sm" variant="outline" onClick={async () => { const sent = b.shipping!.state === 'SENT'; const ref = sent ? '' : await askText(L('Who delivers it, or its number? (the family reads it)', 'مين بيوصّلها، أو رقم الشحنة؟ (العيلة بتشوفه)')); if (ref !== null) act.mutate({ url: `/api/event-bookings/${b.id}/extras`, body: { shipping: { state: sent ? 'ARRIVED' : 'SENT', ref: ref || null } } }) }}>📦 {b.shipping.state === 'SENT' ? L('It arrived', 'الشنطة وصلت') : L('Sent', 'الشنطة اتبعتت')}</Button>}
                {trip && !b.permissionBy && can('events', 'update') && office && <Button size="sm" variant="outline" onClick={async () => { const emergency = await askText(L('The parent signed on paper? Write the emergency number.', 'ولي الأمر مضى على ورق؟ اكتب رقم الطوارئ.')); if (emergency) act.mutate({ url: `/api/event-bookings/${b.id}/extras`, body: { permission: { emergency } } }) }}>{L('Signed on paper', 'مضى على ورق')}</Button>}
                {can('events', 'delete') && <Button size="sm" variant="ghost" className="text-rose-700" onClick={async () => { if (await ask(L('Cancel this booking? Paid money goes back to the family wallet.', 'تلغي الحجز ده؟ الفلوس المدفوعة هترجع لمحفظة العيلة.'))) act.mutate({ url: `/api/event-bookings/${b.id}/cancel` }) }}><Trash2 className="me-1 h-4 w-4" /> {L('Cancel booking', 'الغي الحجز')}</Button>}
              </div>
            )}
          </div>
        ))}
      </section>}

      {noteFor && <ChildNoteDialog eventId={id} attendeeId={noteFor.id} name={noteFor.name} initial={noteFor.passport} onClose={() => setNoteFor(null)} onSaved={refresh} />}
      {editing && <EventEditor open initial={{ ...e, descriptionEn: e.descriptionEn ?? '', descriptionAr: e.descriptionAr ?? '', address: e.address ?? '', onlineUrl: e.onlineUrl ?? '', showLiveUrl: (e as { showLiveUrl?: string | null }).showLiveUrl ?? '', termsEn: e.termsEn ?? '', termsAr: e.termsAr ?? '', days: e.days.map((d) => ({ date: d.date, start: d.start, end: d.end, note: d.note, plan: d.plan, isShow: d.isShow })), team: e.team.map((t) => ({ userId: t.userId, role: t.role, payMode: t.payMode, payAmount: t.payAmount })) }} eventId={id} onClose={() => setEditing(false)} onSaved={() => { setEditing(false); refresh() }} />}
      {closing && <CloseDialog id={id} onClose={() => setClosing(false)} onDone={() => { setClosing(false); refresh() }} />}
      {second && <SecondDate id={id} waiting={waiting} onClose={() => setSecond(false)} />}
      {desk && <DeskBooking e={e} trip={trip} onClose={() => setDesk(false)} onDone={() => { setDesk(false); refresh() }} />}
    </div>
  )
}

function Num({ label, value }: { label: string; value: string }) {
  return <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{label}</p><p className="text-base font-bold text-slate-900">{value}</p></div>
}

interface Child { firstName: string; dob: string; gender: 'MALE' | 'FEMALE'; days?: string[] }
function DeskBooking({ e: ev, trip, onClose, onDone }: { e: Detail['event']; trip: boolean; onClose: () => void; onDone: () => void }) {
  const [phone, setPhone] = useState('')
  const [firstName, setFirst] = useState('')
  const [lastName, setLast] = useState('')
  const [children, setChildren] = useState<Child[]>([{ firstName: '', dob: '', gender: 'MALE' }])
  const [adults, setAdults] = useState(0)
  const [photo, setPhoto] = useState(true)
  const [busy, setBusy] = useState(false)
  const [grant, setGrant] = useState(false)
  const [emergency, setEmergency] = useState('')
  const [address, setAddress] = useState('')
  const eventId = ev.id, box = ev.placeKind === 'ONLINE' && !!ev.kit?.on
  const byDay = picksDays(ev.prices.map((p) => ({ who: p.who, unit: (p.unit ?? 'ALL') as 'ALL' })), ev.days.length)
  const save = async () => {
    setBusy(true)
    try {
      const r = await fetchApi<{ status: string; ticket: string; checkDates: string[] }>(`/api/events/${eventId}/bookings`, { method: 'POST', body: JSON.stringify({ phone, firstName, lastName, children, adults, photoConsent: photo, grant, permission: trip && emergency ? { name: `${firstName} ${lastName}`, emergency } : null, shipping: box ? { address } : null }) })
      notify.success(r.status === 'WAITING' ? L('Full: added to the waiting list', 'كاملة: اتضافوا لقائمة الانتظار') : L(`Booked · ticket EV-${r.ticket}`, `اتحجز · التذكرة EV-${r.ticket}`))
      if (r.checkDates.length) notify.info(L(`${r.checkDates.join(', ')}: the birth date in the file is different. A task was made to check it.`, `${r.checkDates.join('، ')}: تاريخ الميلاد في الملف مختلف. اتعملت مهمة لمراجعته.`))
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
          <p className="text-xs text-slate-500">{L('A mobile that already has an account books on that family (the same name = the same child).', 'موبايل عليه حساب بيحجز على العيلة دي (نفس الاسم = نفس الطفل).')}</p>
          {children.map((c, i) => (
            <div key={i} className="grid grid-cols-[1fr_9rem_auto_auto] items-center gap-2">
              <Input value={c.firstName} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, firstName: e.target.value } : x)))} placeholder={L('Child name', 'اسم الطفل')} />
              <Input type="date" value={c.dob} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, dob: e.target.value } : x)))} />
              <select className="h-10 rounded-lg border border-slate-200 px-2 text-sm" value={c.gender} onChange={(e) => setChildren(children.map((x, j) => (j === i ? { ...x, gender: e.target.value as Child['gender'] } : x)))}><option value="MALE">{L('Boy', 'ولد')}</option><option value="FEMALE">{L('Girl', 'بنت')}</option></select>
              <Button variant="ghost" size="icon" aria-label={L('Remove', 'شيل')} disabled={children.length === 1} onClick={() => setChildren(children.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
              {byDay && <div className="col-span-full flex flex-wrap gap-1">{ev.days.map((d) => { const on = c.days?.includes(d.date) ?? false; return <button key={d.id} type="button" aria-pressed={on} disabled={d.date < today()} onClick={() => setChildren(children.map((x, j) => (j === i ? { ...x, days: on ? x.days!.filter((y) => y !== d.date) : [...(x.days ?? []), d.date] } : x)))} className={`min-h-9 rounded-full border px-3 text-xs disabled:opacity-40 ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white'}`}>{dayText(d.date)}</button> })}<span className="self-center text-xs text-slate-500">{c.days?.length ? '' : L('none chosen = every day', 'من غير اختيار = كل الأيام')}</span></div>}
            </div>
          ))}
          {trip && <Input dir="ltr" inputMode="tel" value={emergency} onChange={(e) => setEmergency(e.target.value)} placeholder={L('Signed the trip paper? The emergency number', 'مضى على ورقة الرحلة؟ رقم الطوارئ')} />}
          {box && <Input value={address} maxLength={300} onChange={(e) => setAddress(e.target.value)} placeholder={L('The address for the tools box', 'عنوان شنطة الأدوات')} />}
          {!!ev.tickets?.grants && <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={grant} onChange={(e) => setGrant(e.target.checked)} /> 🎓 {L('A scholarship seat (free)', 'مكان منحة (مجاني)')}{ev.tickets.grantBy ? ` · ${ev.tickets.grantBy}` : ''}</label>}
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
