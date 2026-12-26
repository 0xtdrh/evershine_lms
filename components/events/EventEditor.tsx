'use client'

/**
 * Events batch 1 — make / edit an event in ONE sheet: what (kind, title, about), where (branch / partner / online / outside),
 * when (one or more days), who (ages, audience, seats + waiting list), money (a price per child / adult and per family group),
 * the team (pay per event) and the rules (cancel window, photos, stamp, certificate).
 */
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Loader2, Plus, Trash2 } from 'lucide-react'
import type { EventGuest } from '@/lib/events/guest-rules'
import type { DayPlan, Kit, Tickets, Trip } from '@/lib/events/special-input'
import { DayExtras, HostFields, KitFields, TicketFields, TripFields, emptyHost, hostBody, type HostDraft } from './special/EditorExtras'
import { EventGuestFields } from './GuestSettings'
import { AUDIENCE_TEXT, GROUP_TEXT, KIND_ICON, KIND_TEXT, PAY_TEXT, PLACE_TEXT, ROLE_TEXT, dayText } from './labels'
import { useDebouncedValue } from '@/hooks/use-debounced-value'

export interface EditorDay { date: string; start: string; end: string; note?: string | null; plan?: DayPlan | null; isShow?: boolean }
export interface EditorPrice { who: 'CHILD' | 'ADULT'; group: string; refId?: string | null; amount: number; unit?: string; packDays?: number | null; labelAr?: string | null; labelEn?: string | null }
export interface EditorTeam { userId: string; role: string; payMode: string; payAmount: number }
export interface EditorValue {
  kind: string; titleEn: string; titleAr: string; descriptionEn: string; descriptionAr: string
  placeKind: string; campusId: string | null; address: string; onlineUrl: string; showLiveUrl?: string
  audience: string; ageFrom: number | null; ageTo: number | null; subjectId: string | null; maxSeats: number | null; waitingList: boolean
  cancelHours: number; showPortal: boolean; showWebsite: boolean; photoRule: string; termsEn: string; termsAr: string
  stamp: boolean; certificate: boolean; managerUserId: string | null
  /** S1331: the guests' passport choices of this event (missing = the company's) */
  guest?: EventGuest | null
  days: EditorDay[]; prices: EditorPrice[]; team: EditorTeam[]
  /** batch 5 */
  lang?: string; tickets?: Tickets | null; trip?: Trip | null; kit?: Kit | null
  /** set = a private event (its price is the host's, the guests come free) */
  host?: { id: string; kind: string } | null
}
interface Options { campuses: { id: string; name: string; kind: string }[]; people: { id: string; name: string; role: string }[]; courses: { id: string; name: string }[] }

export const emptyEvent = (): EditorValue => ({
  kind: 'WORKSHOP', titleEn: '', titleAr: '', descriptionEn: '', descriptionAr: '', placeKind: 'BRANCH', campusId: null, address: '', onlineUrl: '',
  audience: 'ANYONE', ageFrom: null, ageTo: null, subjectId: null, maxSeats: 20, waitingList: true, cancelHours: 24, showPortal: true, showWebsite: false,
  photoRule: 'ASK', termsEn: '', termsAr: '', stamp: true, certificate: false, managerUserId: null,
  days: [{ date: cairoToday(), start: '17:00', end: '19:00' }], prices: [], team: [],
})

const sel = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
const lab = 'mb-1 block text-xs font-medium text-slate-600'
const numOrNull = (v: string) => (v.trim() === '' ? null : Math.max(0, Math.floor(Number(v))) || null)

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="space-y-3 rounded-2xl border border-slate-200 p-3"><h3 className="text-sm font-semibold text-slate-800">{title}</h3>{children}</section>
}
function Check({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4" checked={on} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>
}

/** S1246: groups at the same time, another event, outside the place's free times, more children than it holds. It warns; it never stops you. */
function PlaceCheck({ campusId, days, seats, eventId }: { campusId: string; days: { date: string; start: string; end: string }[]; seats: number | null; eventId: string | null }) {
  const body = useDebouncedValue(JSON.stringify({ campusId, days, seats, eventId }), 600)
  const ok = days.every((d) => /^\d{4}-\d{2}-\d{2}$/.test(d.date) && d.end > d.start)
  const { data } = useQuery({ queryKey: ['event-place-check', body], queryFn: () => fetchApi<{ date: string | null; en: string; ar: string }[]>('/api/events/venues', { method: 'POST', body }), enabled: ok, retry: false, staleTime: 30_000 })
  if (!data?.length) return null
  return <ul className="space-y-1 rounded-2xl bg-amber-50 p-3 text-sm text-amber-900">{data.slice(0, 8).map((w, i) => <li key={i}>⚠️ {w.date ? `${dayText(w.date)}: ` : ''}{L(w.en, w.ar)}</li>)}</ul>
}

export function EventEditor({ open, initial, eventId, onClose, onSaved }: { open: boolean; initial: EditorValue; eventId: string | null; onClose: () => void; onSaved: (id: string) => void }) {
  useI18n()
  const [v, setV] = useState<EditorValue>(initial)
  const [saving, setSaving] = useState(false)
  const [host, setHost] = useState<HostDraft | null>(null)
  const isPrivate = !!v.host || !!host
  const camp = v.days.length > 1
  const set = (p: Partial<EditorValue>) => setV((x) => ({ ...x, ...p }))
  const { data: opt } = useQuery({ queryKey: ['events-options'], queryFn: () => fetchApi<Options>('/api/events/options'), enabled: open })
  const places = (opt?.campuses ?? []).filter((c) => (v.placeKind === 'PARTNER' ? c.kind === 'PARTNER' : c.kind !== 'PARTNER'))

  const save = async () => {
    setSaving(true)
    try {
      const body = { ...v, onlineUrl: v.onlineUrl || null, showLiveUrl: v.showLiveUrl || null, campusId: v.campusId || null, subjectId: v.subjectId || null, managerUserId: v.managerUserId || null,
        // a price by day means nothing once the event is one day long
        prices: isPrivate ? [] : v.prices.map((p) => (camp && p.who === 'CHILD' ? p : { ...p, unit: 'ALL', packDays: null })) }
      const r = eventId
        ? await fetchApi<{ id: string }>(`/api/events/${eventId}`, { method: 'PUT', body: JSON.stringify(body) })
        : await fetchApi<{ id: string }>('/api/events', { method: 'POST', body: JSON.stringify(body) })
      // the event is made first; if its host is refused (no such account …) it stays a draft and the reason is shown
      if (host) await fetchApi(`/api/events/${r.id}/host`, { method: 'PUT', body: hostBody(host) }).then(() => notify.success(L('Saved', 'اتحفظ'))).catch((e: Error) => notify.error(`${L('The event is saved as a draft, but not who it is for', 'الفعالية اتحفظت مسودة، لكن صاحبها لأ')}: ${e.message}`))
      else notify.success(L('Saved', 'اتحفظ'))
      onSaved(r.id)
    } catch (e) {
      notify.error(e instanceof Error ? e.message : L('Could not save', 'ماتحفظش'))
    } finally { setSaving(false) }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] sm:max-w-2xl overflow-y-auto">
        <DialogHeader><DialogTitle>{eventId ? L('Edit the event', 'تعديل الفعالية') : L('New event', 'فعالية جديدة')}</DialogTitle></DialogHeader>
        <div className="space-y-3">
          <Section title={L('What', 'إيه')}>
            <div className="flex flex-wrap gap-1.5">
              {Object.entries(KIND_TEXT()).map(([k, t]) => (
                <button key={k} type="button" onClick={() => set({ kind: k, ...(k === 'ONLINE' ? { placeKind: 'ONLINE' } : {}), ...(k === 'TRIP' && !v.trip ? { trip: { permission: true } } : {}) })} className={`rounded-full border px-3 py-1 text-sm ${v.kind === k ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700'}`}>{KIND_ICON[k]} {t}</button>
              ))}
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><span className={lab}>{L('Title (Arabic)', 'الاسم (عربي)')}</span><Input dir="rtl" value={v.titleAr} onChange={(e) => set({ titleAr: e.target.value })} placeholder="ورشة الروبوت الصغير" /></div>
              <div><span className={lab}>{L('Title (English)', 'الاسم (إنجليزي)')}</span><Input dir="ltr" value={v.titleEn} onChange={(e) => set({ titleEn: e.target.value })} placeholder={L('Little robot workshop', 'Little robot workshop')} /></div>
            </div>
            <div><span className={lab}>{L('About it (Arabic)', 'عنها (عربي)')}</span><Textarea dir="rtl" rows={3} value={v.descriptionAr} onChange={(e) => set({ descriptionAr: e.target.value })} /></div>
            <div><span className={lab}>{L('About it (English)', 'عنها (إنجليزي)')}</span><Textarea dir="ltr" rows={2} value={v.descriptionEn} onChange={(e) => set({ descriptionEn: e.target.value })} /></div>
            <Check on={v.lang === 'EN'} set={(en) => set({ lang: en ? 'EN' : 'AR' })}>{L('For visitors: its page opens in English', 'للسياح: صفحتها تفتح بالإنجليزي')}</Check>
            {!eventId && <Check on={!!host} set={(on) => setHost(on ? { ...emptyHost(), kind: v.kind === 'BIRTHDAY' ? 'FAMILY' : 'COMPANY' } : null)}>{L('A private event: one family or body pays for all (a birthday, a company, a school, a hotel)', 'فعالية خاصة: عيلة أو جهة واحدة بتدفع الكل (عيد ميلاد، شركة، مدرسة، فندق)')}</Check>}
            {host && <HostFields v={host} set={(p) => setHost({ ...host, ...p })} />}
          </Section>

          <Section title={L('Where', 'فين')}>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><span className={lab}>{L('Place', 'المكان')}</span>
                <select className={sel} value={v.placeKind} onChange={(e) => set({ placeKind: e.target.value, campusId: null })}>{Object.entries(PLACE_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              </div>
              {(v.placeKind === 'BRANCH' || v.placeKind === 'PARTNER') && (
                <div><span className={lab}>{v.placeKind === 'PARTNER' ? L('Which partner place', 'أنهي مكان شريك') : L('Which branch', 'أنهي فرع')}</span>
                  <select className={sel} value={v.campusId ?? ''} onChange={(e) => set({ campusId: e.target.value || null })}><option value="">—</option>{places.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
                </div>
              )}
              {v.placeKind === 'OUTSIDE' && <div><span className={lab}>{L('Address', 'العنوان')}</span><Input value={v.address} onChange={(e) => set({ address: e.target.value })} /></div>}
              {v.placeKind === 'ONLINE' && <div><span className={lab}>{L('Meeting link (shown to booked families only)', 'لينك المقابلة (بيظهر للي حجزوا بس)')}</span><Input dir="ltr" value={v.onlineUrl} onChange={(e) => set({ onlineUrl: e.target.value })} placeholder="https://" /></div>}
              {v.placeKind !== 'ONLINE' && <div><span className={lab}>{L('Live link of the show (optional: booked families watch from home on the day)', 'لينك بث العرض (اختياري: العيلات اللي حجزت تتفرج من البيت يومها)')}</span><Input dir="ltr" value={v.showLiveUrl ?? ''} onChange={(e) => set({ showLiveUrl: e.target.value })} placeholder="https://youtube.com/…" /></div>}
            </div>
          </Section>

          <Section title={L('When', 'إمتى')}>
            {v.days.map((d, i) => (
              <div key={i} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] items-end gap-2 sm:grid-cols-[1fr_auto_auto_auto]">
                <div className="col-span-3 sm:col-span-1"><span className={lab}>{L('Day', 'اليوم')} {i + 1}</span><DateInput value={d.date} onChange={(e) => set({ days: v.days.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)) })} /></div>
                <div><span className={lab}>{L('From', 'من')}</span><Input type="time" value={d.start} onChange={(e) => set({ days: v.days.map((x, j) => (j === i ? { ...x, start: e.target.value } : x)) })} /></div>
                <div><span className={lab}>{L('To', 'لحد')}</span><Input type="time" value={d.end} onChange={(e) => set({ days: v.days.map((x, j) => (j === i ? { ...x, end: e.target.value } : x)) })} /></div>
                <Button type="button" variant="ghost" size="icon" disabled={v.days.length === 1} onClick={() => set({ days: v.days.filter((_, j) => j !== i) })} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></Button>
                {camp && <DayExtras plan={d.plan} isShow={d.isShow} set={(p) => set({ days: v.days.map((x, j) => (j === i ? { ...x, ...p } : x)) })} />}
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => { const last = v.days[v.days.length - 1]; const next = new Date(`${last.date}T12:00:00Z`); next.setUTCDate(next.getUTCDate() + 1); set({ days: [...v.days, { date: next.toISOString().slice(0, 10), start: last.start, end: last.end }] }) }}><Plus className="me-1 h-4 w-4" /> {L('Another day (camp)', 'يوم كمان (معسكر)')}</Button>
          </Section>

          {v.campusId && <PlaceCheck campusId={v.campusId} days={v.days.map((d) => ({ date: d.date, start: d.start, end: d.end }))} seats={v.maxSeats} eventId={eventId} />}
          {v.kind === 'TRIP' && <Section title={L('The trip', 'الرحلة')}><TripFields value={v.trip} set={(trip) => set({ trip })} /></Section>}
          {v.placeKind === 'ONLINE' && <Section title={L('The tools box', 'شنطة الأدوات')}><KitFields value={v.kit} set={(kit) => set({ kit })} /></Section>}

          <Section title={L('Who', 'مين')}>
            <div className="grid gap-2 sm:grid-cols-3">
              <div><span className={lab}>{L('Age from', 'السن من')}</span><Input inputMode="numeric" value={v.ageFrom ?? ''} onChange={(e) => set({ ageFrom: numOrNull(e.target.value) })} /></div>
              <div><span className={lab}>{L('Age to', 'السن لحد')}</span><Input inputMode="numeric" value={v.ageTo ?? ''} onChange={(e) => set({ ageTo: numOrNull(e.target.value) })} /></div>
              <div><span className={lab}>{L('Seats (children)', 'الأماكن (أطفال)')}</span><Input inputMode="numeric" value={v.maxSeats ?? ''} onChange={(e) => set({ maxSeats: numOrNull(e.target.value) })} placeholder={L('No limit', 'من غير حد')} /></div>
            </div>
            <div><span className={lab}>{L('Open to', 'مفتوحة لـ')}</span>
              <select className={sel} value={v.audience} onChange={(e) => set({ audience: e.target.value })}>{Object.entries(AUDIENCE_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
            </div>
            <Check on={v.waitingList} set={(waitingList) => set({ waitingList })}>{L('A waiting list when it is full (the next family gets the free seat by itself)', 'قائمة انتظار لما تكمل (العيلة اللي عليها الدور تاخد المكان لوحدها)')}</Check>
          </Section>

          {isPrivate ? <p className="rounded-2xl border border-slate-200 p-3 text-sm text-slate-600">{L('A private event: the guests come free, and who it is for pays the whole price (Money tab).', 'فعالية خاصة: المعازيم ببلاش، وصاحبها بيدفع السعر كله (تاب الفلوس).')}</p> : <Section title={L('Price', 'السعر')}>
            <p className="text-xs text-slate-500">{L('No line = free. The most specific line wins (course > partner > our students / guests > everybody); a tie = the cheaper.', 'من غير سطور = مجانية. السطر الأدق هو اللي بيتطبّق (كورس > شريك > طلابنا / ضيوف > الكل)، ولو اتساووا = الأرخص.')}</p>
            {v.prices.map((p, i) => (
              <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[auto_1fr_1fr_7rem_auto]">
                <div><span className={lab}>{L('For', 'لـ')}</span><select className={sel} value={p.who} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, who: e.target.value as 'CHILD' | 'ADULT' } : x)) })}><option value="CHILD">{L('Child', 'طفل')}</option><option value="ADULT">{L('Adult', 'كبير')}</option></select></div>
                <div><span className={lab}>{L('Who', 'مين')}</span><select className={sel} value={p.group} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, group: e.target.value, refId: null } : x)) })}>{Object.entries(GROUP_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
                {camp && p.who === 'CHILD' && (
                  <div className="col-span-2 flex gap-2 sm:order-last sm:col-span-full">
                    <select aria-label={L('The price is for', 'السعر ده لـ')} className={sel} value={p.unit ?? 'ALL'} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, unit: e.target.value, packDays: e.target.value === 'PACK' ? x.packDays ?? 2 : null } : x)) })}><option value="ALL">{L('The whole event', 'الفعالية كلها')}</option><option value="DAY">{L('One day (the family chooses its days)', 'اليوم الواحد (العيلة بتختار أيامها)')}</option>{v.days.length > 2 && <option value="PACK">{L('A pack of days', 'باقة أيام')}</option>}</select>
                    {p.unit === 'PACK' && <Input className="w-20 shrink-0" aria-label={L('How many days', 'كام يوم')} inputMode="numeric" value={p.packDays ?? ''} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, packDays: numOrNull(e.target.value) } : x)) })} />}
                  </div>
                )}
                <div>{p.group === 'COURSE' ? (<><span className={lab}>{L('Course', 'الكورس')}</span><select className={sel} value={p.refId ?? ''} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, refId: e.target.value || null } : x)) })}><option value="">—</option>{(opt?.courses ?? []).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></>) : p.group === 'PARTNER' ? (<><span className={lab}>{L('Partner id', 'الشريك')}</span><Input value={p.refId ?? ''} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, refId: e.target.value || null } : x)) })} /></>) : null}</div>
                <div><span className={lab}>{L('Amount', 'المبلغ')}</span><Input inputMode="decimal" value={p.amount} onChange={(e) => set({ prices: v.prices.map((x, j) => (j === i ? { ...x, amount: Math.max(0, Number(e.target.value) || 0) } : x)) })} /></div>
                <Button type="button" variant="ghost" size="icon" onClick={() => set({ prices: v.prices.filter((_, j) => j !== i) })} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => set({ prices: [...v.prices, { who: 'CHILD', group: 'ANY', amount: 0 }] })}><Plus className="me-1 h-4 w-4" /> {L('Add a price', 'ضيف سعر')}</Button>
            {v.prices.length > 0 && <details className="rounded-xl bg-slate-50 p-2" open={!!(v.tickets && Object.values(v.tickets).some(Boolean))}><summary className="cursor-pointer text-sm font-medium text-slate-700">{L('Offers: brothers, group, scholarship seats', 'عروض: إخوات، مجموعة، أماكن منحة')}</summary><div className="mt-2"><TicketFields value={v.tickets} set={(tickets) => set({ tickets })} /></div></details>}
          </Section>}

          <Section title={L('Team', 'الفريق')}>
            <div><span className={lab}>{L('Event manager', 'مسؤول الفعالية')}</span>
              <select className={sel} value={v.managerUserId ?? ''} onChange={(e) => set({ managerUserId: e.target.value || null })}><option value="">—</option>{(opt?.people ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select>
            </div>
            {v.team.map((m, i) => (
              <div key={i} className="grid grid-cols-2 items-end gap-2 sm:grid-cols-[1fr_auto_auto_6rem_auto]">
                <div><span className={lab}>{L('Person', 'الشخص')}</span><select className={sel} value={m.userId} onChange={(e) => set({ team: v.team.map((x, j) => (j === i ? { ...x, userId: e.target.value } : x)) })}><option value="">—</option>{(opt?.people ?? []).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
                <div><span className={lab}>{L('Role', 'الدور')}</span><select className={sel} value={m.role} onChange={(e) => set({ team: v.team.map((x, j) => (j === i ? { ...x, role: e.target.value } : x)) })}>{Object.entries(ROLE_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
                <div><span className={lab}>{L('Pay', 'الأجر')}</span><select className={sel} value={m.payMode} onChange={(e) => set({ team: v.team.map((x, j) => (j === i ? { ...x, payMode: e.target.value } : x)) })}>{Object.entries(PAY_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select></div>
                <div><span className={lab}>{m.payMode === 'PERCENT' ? '%' : L('Amount', 'المبلغ')}</span><Input inputMode="decimal" disabled={m.payMode === 'NONE'} value={m.payAmount} onChange={(e) => set({ team: v.team.map((x, j) => (j === i ? { ...x, payAmount: Math.max(0, Number(e.target.value) || 0) } : x)) })} /></div>
                <Button type="button" variant="ghost" size="icon" onClick={() => set({ team: v.team.filter((_, j) => j !== i) })} aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></Button>
              </div>
            ))}
            <Button type="button" variant="outline" size="sm" onClick={() => set({ team: [...v.team, { userId: '', role: 'INSTRUCTOR', payMode: 'NONE', payAmount: 0 }] })}><Plus className="me-1 h-4 w-4" /> {L('Add a team member', 'ضيف حد للفريق')}</Button>
            <p className="text-xs text-slate-500">{L('When the event is closed, an instructor\'s pay goes to his pay statement of that month; others are listed for the salary slip.', 'لما الفعالية تتقفل، أجر المدرب بينزل في كشف حسابه للشهر ده؛ والباقيين بيتكتبوا علشان قسيمة المرتب.')}</p>
          </Section>

          <Section title={L('Rules', 'القواعد')}>
            <div className="grid gap-2 sm:grid-cols-2">
              <div><span className={lab}>{L('Families may cancel until (hours before)', 'العيلة تقدر تلغي لحد (ساعة قبلها)')}</span><Input inputMode="numeric" value={v.cancelHours} onChange={(e) => set({ cancelHours: Math.max(0, Math.floor(Number(e.target.value) || 0)) })} /></div>
              <div><span className={lab}>{L('Photos', 'التصوير')}</span>
                <select className={sel} value={v.photoRule} onChange={(e) => set({ photoRule: e.target.value })}>
                  <option value="ASK">{L('Ask with a small box', 'نسأل بمربع صغير «موافق»')}</option>
                  <option value="TERMS">{L('Part of the terms (shown before booking)', 'جزء من الشروط (بتظهر قبل الحجز)')}</option>
                  <option value="NONE">{L('No photos', 'مفيش تصوير')}</option>
                </select>
              </div>
            </div>
            <div><span className={lab}>{L('Terms (Arabic, optional)', 'الشروط (عربي، اختياري)')}</span><Textarea dir="rtl" rows={2} value={v.termsAr} onChange={(e) => set({ termsAr: e.target.value })} /></div>
            {!isPrivate && <Check on={v.showPortal} set={(showPortal) => set({ showPortal })}>{L('Show it to families in their account', 'تظهر للعيلات في حسابهم')}</Check>}
            <Check on={v.stamp} set={(stamp) => set({ stamp })}>{L('A passport stamp for every child who came', 'ختم في الباسبور لكل طفل حضر')}</Check>
            <Check on={v.certificate} set={(certificate) => set({ certificate })}>{L('A participation certificate for every student who came', 'شهادة مشاركة لكل طالب حضر')}</Check>
          </Section>

          <Section title={L("The guests' passport", 'باسبور الضيف')}>
            <EventGuestFields value={v.guest} subjectId={v.subjectId} onChange={(guest) => set({ guest })} />
          </Section>
        </div>
        <div className="sticky -bottom-4 z-10 -mx-4 mt-3 flex justify-end gap-2 border-t border-slate-100 bg-white px-4 py-3">
          <Button variant="outline" onClick={onClose}>{L('Cancel', 'إلغاء')}</Button>
          <Button onClick={save} disabled={saving}>{saving && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Save', 'احفظ')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
