'use client'

/**
 * Events batch 5 — the editor's parts that appear only when they matter: a camp's day (what we want from it, the show day, its own
 * pieces), the price by day / pack, smart tickets, a trip, the tools box of an online event, and who a private event is for.
 */
import { useState } from 'react'
import { ChevronDown, Plus, Trash2 } from 'lucide-react'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { DayPlan, Kit, Tickets, Trip } from '@/lib/events/special-input'
import type { Piece } from '@/lib/events/template-rules'
import { HOST_TEXT, PIECE_TEXT } from '../labels'

export const sel = 'h-10 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
export const lab = 'mb-1 block text-xs font-medium text-slate-600'
const int = (v: string, max: number) => (v.trim() === '' ? null : Math.min(max, Math.max(0, Math.floor(Number(v) || 0))) || null)
function Box({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return <label className="flex min-h-8 items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={on} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>
}
function NumField({ label, value, max, set, placeholder }: { label: string; value: number | null | undefined; max: number; set: (n: number | null) => void; placeholder?: string }) {
  return <label className="block"><span className={lab}>{label}</span><Input inputMode="numeric" value={value ?? ''} placeholder={placeholder} onChange={(e) => set(int(e.target.value, max))} /></label>
}

/** One day of a camp. Closed it is one line, so five days stay readable on a phone. */
export function DayExtras({ plan, isShow, set }: { plan?: DayPlan | null; isShow?: boolean; set: (p: { plan?: DayPlan | null; isShow?: boolean }) => void }) {
  const [open, setOpen] = useState(false)
  const cur: DayPlan = plan ?? { goal: '', pieces: [] }
  const pieces = (xs: Piece[]) => set({ plan: { ...cur, pieces: xs } })
  return (
    <div className="col-span-full rounded-xl bg-slate-50 px-2 py-1">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)} className="flex min-h-9 w-full items-center justify-between gap-2 text-start text-xs text-slate-700">
        <span className="truncate">{isShow ? '🎤 ' : ''}{cur.goal || L('The plan of this day (optional)', 'خطة اليوم ده (اختياري)')}{cur.pieces.length ? ` · ${L(`${cur.pieces.length} pieces`, arCount(cur.pieces.length, AR_NOUN.item))}` : ''}</span>
        <ChevronDown className={`h-4 w-4 shrink-0 transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-2 pb-2">
          <Box on={!!isShow} set={(v) => set({ isShow: v })}>{L('The show day: families are invited to see the projects (a message the day before)', 'يوم العرض: العيلات معزومة تشوف المشاريع (رسالة قبلها بيوم)')}</Box>
          <label className="block"><span className={lab}>{L('What we want from this day', 'عايزين إيه من اليوم ده')}</span><Input value={cur.goal ?? ''} maxLength={300} onChange={(e) => set({ plan: { ...cur, goal: e.target.value } })} placeholder={L('The robot moves by itself', 'الروبوت يتحرك لوحده')} /></label>
          {cur.pieces.map((p, i) => (
            <div key={p.id} className="grid grid-cols-[7rem_minmax(0,1fr)_4rem_auto] items-center gap-1">
              <select aria-label={L('Kind', 'النوع')} className={sel} value={p.kind} onChange={(e) => pieces(cur.pieces.map((x, j) => (j === i ? { ...x, kind: e.target.value as Piece['kind'] } : x)))}>{Object.entries(PIECE_TEXT()).map(([k, t]) => <option key={k} value={k}>{t}</option>)}</select>
              <Input aria-label={L('Name', 'الاسم')} value={p.title.ar} onChange={(e) => pieces(cur.pieces.map((x, j) => (j === i ? { ...x, title: { ar: e.target.value, en: e.target.value } } : x)))} placeholder={L('Piece', 'الفقرة')} />
              <Input aria-label={L('Minutes', 'دقايق')} inputMode="numeric" value={p.minutes} onChange={(e) => pieces(cur.pieces.map((x, j) => (j === i ? { ...x, minutes: int(e.target.value, 600) ?? 1 } : x)))} />
              <Button type="button" variant="ghost" size="icon" aria-label={L('Remove', 'شيل')} onClick={() => pieces(cur.pieces.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
            </div>
          ))}
          <Button type="button" size="sm" variant="outline" onClick={() => pieces([...cur.pieces, { id: Math.random().toString(36).slice(2, 10), kind: 'ACTIVITY', title: { en: '', ar: '' }, minutes: 30, band: 'ALL', who: 'INSTRUCTOR', note: null }])}><Plus className="me-1 h-4 w-4" /> {L('Add a piece (minutes)', 'ضيف فقرة (بالدقايق)')}</Button>
        </div>
      )}
    </div>
  )
}

/** S1196: one offer wins in a booking, the one that saves the family most. */
export function TicketFields({ value, set }: { value?: Tickets | null; set: (t: Tickets) => void }) {
  const v = value ?? {}
  return (
    <div className="space-y-2">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <NumField label={L('Brothers: each other child off %', 'الإخوات: خصم الطفل التاني وما بعده %')} value={v.siblingPct} max={100} set={(siblingPct) => set({ ...v, siblingPct })} placeholder="—" />
        <NumField label={L('Group: from how many children', 'المجموعة: من كام طفل')} value={v.groupMin} max={50} set={(groupMin) => set({ ...v, groupMin })} placeholder="—" />
        <NumField label={L('Group: off %', 'المجموعة: خصم %')} value={v.groupPct} max={100} set={(groupPct) => set({ ...v, groupPct })} placeholder="—" />
        <label className="block"><span className={lab}>{L('Pay in parts (camps)', 'الدفع على أجزاء (المعسكرات)')}</span><select className="h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm" value={v.parts ?? ''} onChange={(e) => set({ ...v, parts: e.target.value ? Number(e.target.value) : null })}><option value="">{L('No, all at once', 'لأ، مرة واحدة')}</option><option value="2">{L('2 parts', 'جزئين')}</option><option value="3">{L('3 parts', '3 أجزاء')}</option></select></label>
        {!!v.parts && <NumField label={L('Parts only from (EGP)', 'الأجزاء من مبلغ (ج)')} value={v.partsFrom} max={1000000} set={(partsFrom) => set({ ...v, partsFrom })} placeholder="—" />}
        {!!v.parts && <NumField label={L('Last part: days before', 'آخر جزء: قبلها بكام يوم')} value={v.lastDays} max={30} set={(lastDays) => set({ ...v, lastDays })} placeholder="3" />}
        <NumField label={L('Free scholarship seats', 'أماكن منحة مجانية')} value={v.grants} max={500} set={(grants) => set({ ...v, grants })} placeholder="—" />
        {!!v.grants && <label className="col-span-2 block"><span className={lab}>{L('Paid by (optional)', 'على حساب مين (اختياري)')}</span><Input value={v.grantBy ?? ''} maxLength={120} onChange={(e) => set({ ...v, grantBy: e.target.value || null })} /></label>}
      </div>
      <p className="text-xs text-slate-500">{L('Only the biggest offer counts in one booking. The office gives the scholarship seats.', 'أكبر عرض بس هو اللي بيتحسب في الحجز الواحد. وأماكن المنحة بيديها المكتب.')}</p>
    </div>
  )
}

export function TripFields({ value, set }: { value?: Trip | null; set: (t: Trip) => void }) {
  const v: Trip = value ?? { permission: true }
  return (
    <div className="space-y-2">
      <Box on={v.permission} set={(permission) => set({ ...v, permission })}>{L('The parent must approve the trip and write an emergency number', 'ولي الأمر لازم يوافق على الرحلة ويكتب رقم للطوارئ')}</Box>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-[1fr_7rem_7rem]">
        <label className="col-span-2 block sm:col-span-1"><span className={lab}>{L('Where we meet', 'مكان التجمّع')}</span><Input value={v.meetPlace ?? ''} maxLength={200} onChange={(e) => set({ ...v, meetPlace: e.target.value || null })} /></label>
        <label className="block"><span className={lab}>{L('We meet at', 'ساعة التجمّع')}</span><Input type="time" value={v.meetAt ?? ''} onChange={(e) => set({ ...v, meetAt: e.target.value || null })} /></label>
        <label className="block"><span className={lab}>{L('We are back at', 'الرجوع')}</span><Input type="time" value={v.backAt ?? ''} onChange={(e) => set({ ...v, backAt: e.target.value || null })} /></label>
      </div>
      <label className="block"><span className={lab}>{L('What to bring', 'يجيبوا معاهم إيه')}</span><Textarea rows={2} value={v.bring ?? ''} maxLength={500} onChange={(e) => set({ ...v, bring: e.target.value || null })} placeholder={L('A hat, water, a light meal', 'كاب، مياه، ساندوتش')} /></label>
    </div>
  )
}

export function KitFields({ value, set }: { value?: Kit | null; set: (k: Kit) => void }) {
  const v: Kit = value ?? { on: false, fee: 0 }
  return (
    <div className="space-y-2">
      <Box on={v.on} set={(on) => set({ ...v, on })}>{L('We send a tools box to the house before it', 'بنبعت شنطة أدوات للبيت قبلها')}</Box>
      {v.on && (
        <div className="grid gap-2 sm:grid-cols-[1fr_8rem]">
          <label className="block"><span className={lab}>{L('What is in it', 'فيها إيه')}</span><Input value={v.items ?? ''} maxLength={500} onChange={(e) => set({ ...v, items: e.target.value || null })} /></label>
          <label className="block"><span className={lab}>{L('Delivery (once per booking)', 'التوصيل (مرة لكل حجز)')}</span><Input inputMode="decimal" value={v.fee} onChange={(e) => set({ ...v, fee: Math.max(0, Number(e.target.value) || 0) })} /></label>
        </div>
      )}
    </div>
  )
}

// ── who a private event is for ──────────────────────────────────────────────

export interface HostDraft { kind: string; name: string; contactName: string; phone: string; amount: number; note: string; childName: string }
export const emptyHost = (): HostDraft => ({ kind: 'COMPANY', name: '', contactName: '', phone: '', amount: 0, note: '', childName: '' })
export const hostBody = (h: HostDraft) => JSON.stringify({ ...h, contactName: h.contactName || null, phone: h.phone || null, note: h.note || null, childName: h.childName || null })

export function HostFields({ v, set, fixed }: { v: HostDraft; set: (p: Partial<HostDraft>) => void; /** the invoice is out */ fixed?: boolean }) {
  const family = v.kind === 'FAMILY'
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {Object.entries(HOST_TEXT()).map(([k, t]) => <button key={k} type="button" disabled={fixed} aria-pressed={v.kind === k} onClick={() => set({ kind: k })} className={`min-h-9 rounded-full border px-3 text-sm ${v.kind === k ? 'border-indigo-500 bg-indigo-50 text-indigo-800' : 'border-slate-200 bg-white text-slate-700'}`}>{t}</button>)}
      </div>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="block"><span className={lab}>{family ? L('The parent’s name', 'اسم ولي الأمر') : L('Its name', 'اسمها')}</span><Input value={v.name} maxLength={120} onChange={(e) => set({ name: e.target.value })} /></label>
        <label className="block"><span className={lab}>{family ? L('The mobile of the family account', 'موبايل حساب العيلة') : L('Mobile', 'الموبايل')}</span><Input dir="ltr" inputMode="tel" value={v.phone} maxLength={20} onChange={(e) => set({ phone: e.target.value })} /></label>
        {family ? <label className="block"><span className={lab}>{L('The birthday child (first name)', 'صاحب عيد الميلاد (الاسم الأول)')}</span><Input value={v.childName} maxLength={60} onChange={(e) => set({ childName: e.target.value })} /></label>
          : <label className="block"><span className={lab}>{L('Who we talk to', 'بنتكلم مع مين')}</span><Input value={v.contactName} maxLength={120} onChange={(e) => set({ contactName: e.target.value })} /></label>}
        <label className="block"><span className={lab}>{L('The whole price', 'السعر كله')}</span><Input inputMode="decimal" disabled={fixed && family} value={v.amount} onChange={(e) => set({ amount: Math.max(0, Number(e.target.value) || 0) })} /></label>
      </div>
      <label className="block"><span className={lab}>{L('Notes', 'ملاحظات')}</span><Input value={v.note} maxLength={500} onChange={(e) => set({ note: e.target.value })} /></label>
    </div>
  )
}
