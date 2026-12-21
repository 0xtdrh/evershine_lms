'use client'

/**
 * Events batch 4 — the partners of one event: who does what (S1228), the money between us (S1230) with a calculator before the deal (S1247),
 * the seats kept for it and its own link (S1231), its logo (S1232), the sponsor package (S1244) and the rating after the event (S1236).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Calculator, Copy, FileText, Handshake, Loader2, Pencil, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { ListEmpty } from '@/components/ui/list-empty'
import { EVENT_PARTNER_ROLES, PARTNER_ROLE_NAME, PIECE_KINDS, PIECE_NAME, calculate, type EventPartnerRole, type MoneyKind, type MoneyPiece } from '@/lib/events/partner-rules'
import { dayText, money } from '../labels'

type Two = { en: string; ar: string }
export interface PartnerRow {
  id: string; partnerId: string; name: string; contact: string | null; phone: string | null; roles: EventPartnerRole[]; logo: string | null; showLogo: boolean
  seats: number | null; seatPrice: number | null; holdUntil: string | null; usedSeats: number; askContact: boolean; agreed: number | null; packKey: string | null; packName: Two | null
  pieces: MoneyPiece[]; share: { lines: { kind: string; label: string; labelAr: string; amount: number; payer: string }[]; balance: number } | null; collects: boolean
  link: string | null; views: number; booked: number; came: number; ourRating: number | null; ourNote: string | null; theirRating: number | null; theirNote: string | null; statement: { number: string; status: string } | null
}
interface Data {
  list: PartnerRow[]; packs: { key: string; ar: string; en: string; amount: number; benefits: string[] }[]; choices: { id: string; name: string }[]; status: string; isPublic: boolean; maxSeats: number | null
  editable: boolean; mayEdit: boolean; mayMoney: boolean; seesMoney: boolean
}
interface Draft { partnerId: string; roles: EventPartnerRole[]; pieces: { kind: MoneyKind; value: string }[]; seats: string; seatPrice: string; holdUntil: string; showLogo: boolean; askContact: boolean; packKey: string }

const sel = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm'
const lab = 'mb-1 block text-xs font-medium text-slate-600'
export const roleText = (r: EventPartnerRole) => `${PARTNER_ROLE_NAME[r].icon} ${L(PARTNER_ROLE_NAME[r].en, PARTNER_ROLE_NAME[r].ar)}`
export const balanceText = (b: number) => (b > 0 ? L(`It owes us ${money(b)}`, `عليه لينا ${money(b)}`) : b < 0 ? L(`We owe it ${money(-b)}`, `علينا ليه ${money(-b)}`) : L('Nothing between us', 'مفيش حاجة بيننا'))
const PIECE_LABEL = (k: MoneyKind) => (k === 'PERCENT' ? L('% of the income', 'نسبة % من الدخل') : L(PIECE_NAME[k].en, PIECE_NAME[k].ar))
const emptyDraft = (): Draft => ({ partnerId: '', roles: [], pieces: [], seats: '', seatPrice: '', holdUntil: '', showLogo: true, askContact: false, packKey: '' })
const numbers = (l: Draft['pieces']): MoneyPiece[] => l.map((p) => ({ kind: p.kind, value: Number(p.value) })).filter((p) => p.value > 0)

function Tick({ on, set, children }: { on: boolean; set: (v: boolean) => void; children: React.ReactNode }) {
  return <label className="flex min-h-10 items-start gap-2 pt-1 text-sm"><input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0" checked={on} onChange={(e) => set(e.target.checked)} /><span>{children}</span></label>
}

/** The money pieces, used by the form and by the calculator. */
function Pieces({ value, set }: { value: Draft['pieces']; set: (v: Draft['pieces']) => void }) {
  const left = PIECE_KINDS.filter((k) => !value.some((p) => p.kind === k))
  return (
    <div className="space-y-2">
      {value.map((p, i) => (
        <div key={p.kind} className="grid grid-cols-[minmax(0,1fr)_6rem_auto] items-center gap-2">
          <select aria-label={L('Kind of money', 'نوع الفلوس')} className={sel} value={p.kind} onChange={(e) => set(value.map((x, j) => (j === i ? { ...x, kind: e.target.value as MoneyKind } : x)))}>
            {[p.kind, ...left].map((k) => <option key={k} value={k}>{PIECE_LABEL(k)}</option>)}
          </select>
          <Input aria-label={L('Amount', 'القيمة')} className="h-11" inputMode="decimal" value={p.value} onChange={(e) => set(value.map((x, j) => (j === i ? { ...x, value: e.target.value } : x)))} />
          <Button type="button" variant="ghost" size="icon" aria-label={L('Remove', 'شيل')} onClick={() => set(value.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></Button>
        </div>
      ))}
      {left.length > 0 && <Button type="button" size="sm" variant="outline" onClick={() => set([...value, { kind: left[0], value: '' }])}><Plus className="me-1 h-4 w-4" /> {L('Add money', 'ضيف فلوس')}</Button>}
    </div>
  )
}

export function PartnersPanel({ id, price, onChanged }: { id: string; /** a child's usual price, to start the calculator */ price: number; onChanged: () => void }) {
  useI18n()
  const qc = useQueryClient()
  const key = ['event-partners', id]
  const { data: d, isLoading, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Data>(`/api/events/${id}/partners`) })
  const [form, setForm] = useState<Draft | null>(null)
  const [calc, setCalc] = useState(false)
  const run = useMutation({
    mutationFn: ({ method, body, q }: { method: string; body?: unknown; q?: string }) => fetchApi<Data>(`/api/events/${id}/partners${q ?? ''}`, { method, body: body ? JSON.stringify(body) : undefined }),
    onSuccess: (r) => { qc.setQueryData(key, r); qc.invalidateQueries({ queryKey: ['event-money', id] }); setForm(null); notify.success(L('Saved', 'اتحفظ')); onChanged() },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  if (!d) return <p className="text-sm text-rose-700">{(error as Error)?.message}</p>
  const edit = (p: PartnerRow) => setForm({
    partnerId: p.partnerId, roles: p.roles, pieces: p.pieces.filter((x) => !(p.packKey && x.kind === 'SPONSOR')).map((x) => ({ kind: x.kind, value: String(x.value) })), seats: p.seats ? String(p.seats) : '', seatPrice: p.seatPrice === null ? '' : String(p.seatPrice),
    holdUntil: p.holdUntil ?? '', showLogo: p.showLogo, askContact: p.askContact, packKey: p.packKey ?? '',
  })
  const open = d.status === 'DRAFT' || d.status === 'PUBLISHED'
  const collector = d.list.find((p) => p.collects)?.partnerId ?? ''
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        {d.editable && d.mayEdit && <Button size="sm" className="h-10" onClick={() => setForm(emptyDraft())}><Plus className="me-1 h-4 w-4" /> {L('Add a partner', 'ضيف شريك')}</Button>}
        {d.seesMoney && <Button size="sm" variant="outline" className="h-10" onClick={() => setCalc(true)}><Calculator className="me-1 h-4 w-4" /> {L('Profit calculator', 'حاسبة الربح')}</Button>}
      </div>

      {!d.list.length && <ListEmpty icon={Handshake} title={L('No partners in this event', 'مفيش شركا في الفعالية دي')} hint={L('A school that hosts it, a sponsor, or someone who brings families: add it here and it gets its own link and numbers.', 'مدرسة هتستضيفها، راعي، أو حد بيجيب عيلات: ضيفه هنا وهيبقى له لينك وأرقام لوحده.')} />}

      {d.list.length > 0 && d.mayMoney && d.isPublic && (
        <label className="block rounded-2xl border border-slate-200 bg-white p-3"><span className={lab}>{L('Who takes the families’ money?', 'مين بياخد فلوس العيلات؟')}</span>
          <select className={sel} disabled={!open || run.isPending} value={collector} onChange={(e) => run.mutate({ method: 'PATCH', body: { collector: e.target.value || null } })}>
            <option value="">{L('TechNova (invoices on the system)', 'TechNova (فواتير على السيستم)')}</option>{d.list.map((p) => <option key={p.partnerId} value={p.partnerId}>{p.name}</option>)}
          </select>
          {collector && <span className="mt-1 block text-xs text-amber-800">{L('Families are told to pay at the partner, and no invoice is made.', 'العيلات بيتقال لهم يدفعوا عند الشريك، ومفيش فاتورة بتطلع.')}</span>}
        </label>
      )}

      {d.list.map((p) => (
        <section key={p.id} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <a href={`/dashboard/partners/${p.partnerId}?tab=events`} className="font-bold text-slate-900 hover:underline">{p.name}</a>
              <p className="flex flex-wrap gap-1 pt-1">{p.roles.map((r) => <span key={r} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-800">{roleText(r)}</span>)}{p.packName && <span className="rounded-full bg-amber-100 px-2 py-0.5 text-xs text-amber-900">{L(p.packName.en, p.packName.ar)}</span>}</p>
              {(p.contact || p.phone) && <p className="pt-1 text-xs text-slate-500">{p.contact} {p.phone && <a href={`tel:${p.phone}`} dir="ltr" className="text-indigo-700 underline">{p.phone}</a>}</p>}
            </div>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {p.logo ? <img src={p.logo} alt={p.name} className="keep-light h-14 w-20 shrink-0 rounded-lg bg-white object-contain p-1" /> : p.showLogo && <a href={`/dashboard/partners/${p.partnerId}?tab=events`} className="shrink-0 text-xs text-indigo-700 underline">{L('Add its logo', 'ضيف اللوجو')}</a>}
          </div>

          <div className="grid grid-cols-3 gap-2 text-center text-sm">
            <Fact label={L('Opened its link', 'فتحوا اللينك')} value={String(p.views)} />
            <Fact label={L('Booked through it', 'حجزوا عن طريقه')} value={String(p.booked)} />
            <Fact label={L('Came', 'حضروا')} value={String(p.came)} />
          </div>
          {p.seats && <p className="text-sm text-slate-700">🪑 {L(`${p.usedSeats} of ${p.seats} kept seats used`, `${p.usedSeats} من ${p.seats} مقعد محجوز اتستخدموا`)}{p.seatPrice !== null ? ` · ${p.seatPrice ? money(p.seatPrice) : L('free', 'مجانًا')}` : ''}{p.holdUntil ? ` · ${L('until', 'لحد')} ${dayText(p.holdUntil)}` : ''}</p>}
          {p.agreed !== null && <p className="text-sm text-slate-700">✅ {L(`${p.agreed} families agreed that the sponsor contacts them`, `${arCount(p.agreed, AR_NOUN.family)} وافقوا إن الراعي يتواصل معاهم`)}</p>}
          {p.share && (
            <div className="rounded-xl bg-slate-50 p-3 text-sm">
              {p.share.lines.map((l) => <p key={l.kind} className="flex justify-between gap-2 text-slate-700"><span>{L(l.label, l.labelAr)}</span><span dir="ltr">{l.payer === 'PARTNER' ? '+' : '−'}{money(l.amount)}</span></p>)}
              <p className={`mt-1 border-t border-slate-200 pt-1 font-semibold ${p.share.balance > 0 ? 'text-emerald-700' : p.share.balance < 0 ? 'text-rose-700' : 'text-slate-600'}`}>{balanceText(p.share.balance)}</p>
              <p className="text-xs text-slate-500">{p.statement ? <>{L('In statement', 'في كشف')} <span dir="ltr">{p.statement.number}</span></> : d.status === 'DONE' ? L('Goes into its next statement.', 'هيدخل في كشف الحساب الجاي بتاعه.') : L('So far. After the event is closed it goes into its statement.', 'لحد دلوقتي. بعد قفل الفعالية بيدخل في كشف حسابه.')}</p>
            </div>
          )}
          {d.status === 'DONE' && (
            <div className="space-y-1 text-sm">
              {d.mayEdit && <div className="flex flex-wrap items-center gap-2"><span className="text-slate-600">{L('How was it with them?', 'الشغل معاهم كان إزاي؟')}</span><span dir="ltr">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" aria-label={L(`${n} of 5`, `${n} من 5`)} className={`min-h-10 px-1 text-xl ${(p.ourRating ?? 0) >= n ? '' : 'opacity-30 grayscale'}`} onClick={async () => { const note = await askText(L('A note for the team (optional)', 'ملاحظة للفريق (اختياري)'), { value: p.ourNote ?? '', min: 0 }); if (note !== null) run.mutate({ method: 'PATCH', body: { partnerId: p.partnerId, rating: n, note: note || null } }) }}>⭐</button>)}</span></div>}
              {p.ourNote && <p className="text-xs text-slate-600">{p.ourNote}</p>}
              {p.theirRating && <p className="text-xs text-slate-600">{L('They rated us', 'قيّمونا')}: <span dir="ltr">{'⭐'.repeat(p.theirRating)}</span> {p.theirNote}</p>}
              {/* S1396: the report the partner gets (print / PDF + WhatsApp) */}
              <a href={`/reports/event-sponsor/${id}?partner=${p.partnerId}`} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-medium text-indigo-700 hover:underline"><FileText className="h-3.5 w-3.5" /> {L('Report for the partner', 'تقرير للشريك')}</a>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {p.link && <Button size="sm" variant="outline" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/s/${p.link}`); notify.success(L('Its link is copied', 'لينك الشريك اتنسخ')) }}><Copy className="me-1 h-4 w-4" /> {L('Its link', 'لينك الشريك')}</Button>}
            {d.editable && d.mayEdit && !p.statement && <Button size="sm" variant="ghost" onClick={() => edit(p)}><Pencil className="me-1 h-4 w-4" /> {L('Edit', 'عدّل')}</Button>}
            {d.mayEdit && !p.statement && <Button size="sm" variant="ghost" className="text-rose-700" onClick={async () => { if (await ask(L(`Take ${p.name} off this event? Its kept seats open for everybody.`, `تشيل ${p.name} من الفعالية؟ المقاعد المحجوزة له هتتفتح للكل.`), { danger: true })) run.mutate({ method: 'DELETE', q: `?partnerId=${p.partnerId}` }) }}>{L('Take off', 'شيله')}</Button>}
          </div>
        </section>
      ))}

      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
          <DialogHeader><DialogTitle>{d.list.find((p) => p.partnerId === form?.partnerId)?.name ?? L('Add a partner', 'ضيف شريك')}</DialogTitle></DialogHeader>
          {form && <Form v={form} d={d} isNew={!d.list.some((p) => p.partnerId === form.partnerId)} set={(p) => setForm({ ...form, ...p })} />}
          <div className="flex justify-end"><Button disabled={run.isPending || !form?.partnerId || !form.roles.length} onClick={() => run.mutate({ method: 'PUT', body: {
            partnerId: form!.partnerId, roles: form!.roles, pieces: numbers(form!.pieces), seats: Number(form!.seats) || null, seatPrice: form!.seats && form!.seatPrice.trim() !== '' ? Number(form!.seatPrice) || 0 : null,
            holdUntil: form!.seats ? form!.holdUntil || null : null, showLogo: form!.showLogo, askContact: form!.askContact, packKey: form!.packKey || null,
          } })}>{L('Save', 'احفظ')}</Button></div>
        </DialogContent>
      </Dialog>
      {calc && <CalcDialog price={price} children0={d.maxSeats ?? 20} onClose={() => setCalc(false)} />}
    </div>
  )
}

const Fact = ({ label, value }: { label: string; value: string }) => <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{label}</p><b className="text-slate-900">{value}</b></div>

function Form({ v, d, isNew, set }: { v: Draft; d: Data; isNew: boolean; set: (p: Partial<Draft>) => void }) {
  const pack = d.packs.find((p) => p.key === v.packKey)
  return (
    <div className="space-y-3">
      {isNew && (
        <label className="block"><span className={lab}>{L('Partner', 'الشريك')}</span>
          <select className={sel} value={v.partnerId} onChange={(e) => set({ partnerId: e.target.value })}><option value="">{L('Choose…', 'اختار…')}</option>{d.choices.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <span className="mt-1 block text-xs text-slate-500">{L('Not in the list? Send it the sign-up link from Events › Partners.', 'مش في القايمة؟ ابعت له لينك التسجيل من الفعاليات › الشركا.')}</span>
        </label>
      )}
      <div><span className={lab}>{L('What it does in the event', 'دوره في الفعالية')}</span>
        <div className="flex flex-wrap gap-1.5">{EVENT_PARTNER_ROLES.map((r) => { const on = v.roles.includes(r); return <button key={r} type="button" aria-pressed={on} onClick={() => set({ roles: on ? v.roles.filter((x) => x !== r) : [...v.roles, r] })} className={`min-h-10 rounded-full border px-3 text-sm ${on ? 'border-indigo-500 bg-indigo-50 font-semibold text-indigo-800' : 'border-slate-200 bg-white text-slate-600'}`}>{roleText(r)}</button> })}</div>
      </div>
      {d.mayMoney && v.roles.includes('SPONSOR') && (
        <label className="block"><span className={lab}>{L('Sponsor package', 'باقة الرعاية')}</span>
          <select className={sel} value={v.packKey} onChange={(e) => set({ packKey: e.target.value })}><option value="">{L('No package', 'من غير باقة')}</option>{d.packs.map((p) => <option key={p.key} value={p.key}>{L(p.en || p.ar, p.ar)}{p.amount ? ` · ${money(p.amount)}` : ''}</option>)}</select>
          {pack && <ul className="mt-1 list-disc ps-5 text-xs text-slate-600">{pack.benefits.map((b) => <li key={b}>{b}</li>)}</ul>}
          {pack && !pack.amount && <span className="text-xs text-amber-800">{L('This package has no price yet (Events › Partners).', 'الباقة دي لسه من غير سعر (الفعاليات › الشركا).')}</span>}
        </label>
      )}
      {v.roles.includes('SPONSOR') && <Tick on={v.askContact} set={(askContact) => set({ askContact })}>{L('Ask families in the booking: may this sponsor contact you? (their choice, off by default)', 'نسأل العيلة في الحجز: الراعي ده يتواصل معاكم؟ (براحتهم، ومش متعلّم عليها)')}</Tick>}
      {d.mayMoney && <div><span className={lab}>{L('The money between us', 'الفلوس بيننا')}</span><Pieces value={v.pieces} set={(pieces) => set({ pieces })} />
        <p className="mt-1 text-xs text-slate-500">{L('A share goes to whoever does not take the families’ money. Rent is always ours to pay, sponsorship always theirs.', 'النصيب بيروح للي مش بيحصّل من العيلات. الإيجار دايمًا علينا، والرعاية دايمًا عليهم.')}</p></div>}
      {d.isPublic && (
        <div className="grid grid-cols-2 gap-2">
          <label className="block"><span className={lab}>{L('Seats kept for its families', 'مقاعد محجوزة لناسه')}</span><Input className="h-11" inputMode="numeric" value={v.seats} placeholder={L('None', 'مفيش')} onChange={(e) => set({ seats: e.target.value.replace(/\D/g, '') })} /></label>
          {v.seats && <label className="block"><span className={lab}>{L('Price of such a seat', 'سعر المقعد ده')}</span><Input className="h-11" inputMode="decimal" value={v.seatPrice} placeholder={L('The usual price', 'السعر العادي')} onChange={(e) => set({ seatPrice: e.target.value })} /></label>}
          {v.seats && <div className="col-span-2"><span className={lab}>{L('Kept until (then open for everybody)', 'محجوزة لحد (وبعدها بتتفتح للكل)')}</span><DateInput value={v.holdUntil} onChange={(e) => set({ holdUntil: e.target.value })} /></div>}
        </div>
      )}
      <Tick on={v.showLogo} set={(showLogo) => set({ showLogo })}>{L('Show its name and logo on the event page, tickets, certificates and posters', 'يظهر اسمه واللوجو على صفحة الفعالية والتذاكر والشهادات والبوسترات')}</Tick>
    </div>
  )
}

/** S1247: play with the numbers before the deal; nothing here is saved. */
function CalcDialog({ price, children0, onClose }: { price: number; children0: number; onClose: () => void }) {
  const [v, setV] = useState({ children: String(children0), price: String(price || ''), fixed: '', perChild: '' })
  const [pieces, setPieces] = useState<Draft['pieces']>([{ kind: 'PERCENT', value: '30' }])
  const [collects, setCollects] = useState(false)
  const n = (s: string) => Math.max(0, Number(s) || 0)
  const r = calculate({ children: n(v.children), price: n(v.price), fixed: n(v.fixed), perChild: n(v.perChild), pieces: numbers(pieces), partnerCollects: collects })
  const field = (k: keyof typeof v, en: string, ar: string) => <label className="block"><span className={lab}>{L(en, ar)}</span><Input className="h-11" inputMode="decimal" value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} /></label>
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[92vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{L('Profit calculator', 'حاسبة الربح')}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-2">{field('children', 'Children', 'عدد الأطفال')}{field('price', 'Price of a child', 'سعر الطفل')}{field('fixed', 'Fixed cost (the whole event)', 'تكلفة ثابتة (للفعالية)')}{field('perChild', 'Cost per child', 'تكلفة كل طفل')}</div>
        <div><span className={lab}>{L('The deal with the partner', 'الاتفاق مع الشريك')}</span><Pieces value={pieces} set={setPieces} /></div>
        <Tick on={collects} set={setCollects}>{L('The partner takes the families’ money', 'الشريك هو اللي بيحصّل من العيلات')}</Tick>
        <div className="grid grid-cols-2 gap-2">
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{L('We keep', 'يتبقى لنا')}</p><b className={r.ours >= 0 ? 'text-emerald-700' : 'text-rose-700'}>{money(r.ours)}</b></div>
          <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">{L('The partner takes', 'الشريك ياخد')}</p><b className="text-slate-900">{money(r.partner)}</b></div>
        </div>
        <p className="text-sm text-slate-700">{r.even === null ? L('We lose at any number of children: change the deal.', 'خسارة مهما كان العدد: غيّر الاتفاق.') : r.even === 0 ? L('We do not lose even if nobody comes.', 'مش هنخسر حتى لو محدش جه.') : L(`We do not lose from ${r.even} children up.`, `مش بنخسر من أول ${arCount(r.even, AR_NOUN.child)}.`)}</p>
      </DialogContent>
    </Dialog>
  )
}
