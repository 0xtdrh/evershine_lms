'use client'

/** Events batch 5 — the money of one event: who pays for a private one (S1193, S1194), and its account: in, cost, profit, budget, who joined after it (S1197). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSignature, FileText, Loader2, Pencil, Printer, Receipt, Undo2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { L } from '@/lib/i18n/client'
import { methodLabel } from '@/lib/fees/method-label'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask } from '@/components/ui/confirm-dialog'
import { StatusPill } from '@/components/ui/status-pill'
import { PaymentMethodSelect } from '@/components/fees/PaymentMethodSelect'
import { HOST_TEXT, dayText, money } from '../labels'
import { HostFields, emptyHost, hostBody, lab, type HostDraft } from './EditorExtras'
import { HostList } from './HostList'

interface Pay { id: string; direction: string; amount: number; method: string; paidAt: string; reference: string | null; note: string | null }
interface Host {
  kind: string; status: string; name: string; contactName: string | null; phone: string | null; childName: string | null; packName: string | null; note: string | null; amount: number | null; takes: boolean
  invoice: { id: string; number: string; total: number; paid: number; status: string } | null; body: { number: string | null; paid: number; left: number; payments: Pay[] } | null
}
interface Exp { id: string; title: string; amount: number; date: string; isApproved: boolean }
interface Account { partners: number; income: number; expenses: number; team: number; cost: number; profit: number; budget: number | null; left: number | null; over: boolean; costFrom: 'REAL' | 'TYPED' | 'PLANNED'; came: number; joined: number; joinDays: number; linked: Exp[]; pickable: Exp[]; canLink: boolean; canBudget: boolean }

const card = 'space-y-3 rounded-2xl border border-slate-200 bg-white p-4'

export function MoneyPanel({ id, open: live, hasBookings, seesMoney, mayEdit, onChanged }: { id: string; /** draft or published */ open: boolean; hasBookings: boolean; seesMoney: boolean; mayEdit: boolean; onChanged: () => void }) {
  return <div className="space-y-3"><HostCard id={id} live={live} hasBookings={hasBookings} mayEdit={mayEdit} onChanged={onChanged} />{seesMoney && <AccountCard id={id} />}</div>
}

function HostCard({ id, live, hasBookings, mayEdit, onChanged }: { id: string; live: boolean; hasBookings: boolean; mayEdit: boolean; onChanged: () => void }) {
  const qc = useQueryClient()
  const key = ['event-host', id]
  const { data: h, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Host | null>(`/api/events/${id}/host`) })
  const [form, setForm] = useState<HostDraft | null>(null)
  const [pay, setPay] = useState<{ direction: 'IN' | 'OUT'; amount: string; method: string; paidAt: string; reference: string } | null>(null)
  const done = () => { qc.invalidateQueries({ queryKey: key }); qc.invalidateQueries({ queryKey: ['event-money', id] }); onChanged() }
  const run = useMutation({
    mutationFn: ({ url, method, body }: { url: string; method: string; body: string }) => fetchApi(url, { method, body }),
    onSuccess: () => { setForm(null); setPay(null); notify.success(L('Saved', 'اتحفظ')); done() }, onError: (e: Error) => notify.error(e.message),
  })
  const [sent, setSent] = useState<{ link: string; whatsapp: string } | null>(null)
  const offer = useMutation({ mutationFn: () => fetchApi<{ link: string; whatsapp: string }>(`/api/events/${id}/host/quote`, { method: 'POST' }), onSuccess: setSent, onError: (e: Error) => notify.error(e.message) })
  if (isLoading) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const start = () => setForm(h ? { kind: h.kind, name: h.name, contactName: h.contactName ?? '', phone: h.phone ?? '', amount: h.amount ?? 0, note: h.note ?? '', childName: h.childName ?? '' } : emptyHost())
  const out = !!(h?.invoice || h?.body?.number)
  return (
    <section className={card}>
      {!h ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600">{L('Open to families: each booking pays its own price.', 'مفتوحة للعيلات: كل حجز بيدفع سعره.')}</p>
          {live && mayEdit && !hasBookings && <Button size="sm" variant="outline" onClick={start}>{L('Make it private (one host pays)', 'خلّيها خاصة (جهة واحدة بتدفع)')}</Button>}
        </div>
      ) : (
        <>
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-xs text-slate-500">{L('Private event for', 'فعالية خاصة لـ')} {HOST_TEXT()[h.kind]}{h.packName ? ` · ${h.packName}` : ''}</p>
              <b className="text-slate-900">{h.name}</b>{h.childName && <span className="text-sm text-slate-600"> · 🎂 {h.childName}</span>}
              <p className="text-xs text-slate-500">{[h.contactName, h.note].filter(Boolean).join(' · ')} {h.phone && <a href={`tel:${h.phone}`} dir="ltr" className="text-indigo-700 underline">{h.phone}</a>}</p>
            </div>
            <div className="text-end">{h.amount !== null && <b className="block">{money(h.amount)}</b>}{h.status === 'ASKED' && <StatusPill status="PENDING">{L('The family asked', 'العيلة طلبت')}</StatusPill>}</div>
          </div>
          {h.invoice && <a href={`/dashboard/fees/${h.invoice.id}`} className="flex min-h-10 items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 text-sm"><span dir="ltr" className="underline">{h.invoice.number}</span><span className={h.invoice.paid >= h.invoice.total ? 'text-emerald-700' : 'text-amber-700'}>{money(h.invoice.paid)} / {money(h.invoice.total)}</span></a>}
          {h.body?.number && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3 text-sm">
              <p className="flex items-center justify-between gap-2"><span dir="ltr" className="font-medium">{h.body.number}</span><span className={h.body.left > 0 ? 'text-amber-700' : h.body.left < 0 ? 'text-rose-700' : 'text-emerald-700'}>{h.body.left > 0 ? L(`Left: ${money(h.body.left)}`, `الباقي: ${money(h.body.left)}`) : h.body.left < 0 ? L(`To return: ${money(-h.body.left)}`, `نرجّع لهم: ${money(-h.body.left)}`) : L('Fully paid', 'مدفوعة بالكامل')}</span></p>
              {h.body.payments.map((p) => <p key={p.id} className="flex justify-between gap-2 text-xs text-slate-600"><span>{dayText(p.paidAt.slice(0, 10))} · {methodLabel(p.method, L('en', 'ar') as 'en' | 'ar')}{p.reference ? ` · ${p.reference}` : ''}</span><span>{p.direction === 'OUT' ? '−' : ''}{money(p.amount)}</span></p>)}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {live && mayEdit && !out && <Button size="sm" disabled={run.isPending} onClick={async () => { if (await ask(h.kind === 'FAMILY' ? L(`Agree and issue an invoice of ${money(h.amount ?? 0)} to the family? The event is published and the family gets the link for its guests.`, `تأكّد وتطلّع فاتورة بـ ${money(h.amount ?? 0)} للعيلة؟ الفعالية هتتنشر والعيلة هيوصلها لينك المعازيم.`) : L(`Issue the invoice of ${money(h.amount ?? 0)} and publish the event?`, `تطلّع فاتورة بـ ${money(h.amount ?? 0)} وتنشر الفعالية؟`))) run.mutate({ url: `/api/events/${id}/host`, method: 'POST', body: '{}' }) }}><Receipt className="me-1 h-4 w-4" /> {h.status === 'ASKED' ? L('Agree + invoice', 'وافق + فاتورة') : L('Issue the invoice', 'طلّع الفاتورة')}</Button>}
            {live && mayEdit && !out && h.kind !== 'FAMILY' && (h.amount ?? 0) > 0 && <Button size="sm" variant="outline" disabled={offer.isPending} onClick={() => offer.mutate()}><FileSignature className="me-1 h-4 w-4" /> {L('Send a price offer', 'ابعت عرض سعر')}</Button>}
            {h.body?.number && h.takes && h.body.left > 0 && <Button size="sm" onClick={() => setPay({ direction: 'IN', amount: String(h.body!.left), method: 'Cash', paidAt: cairoToday(), reference: '' })}><Receipt className="me-1 h-4 w-4" /> {L('Record a payment', 'سجّل دفعة')}</Button>}
            {h.body?.number && h.takes && h.body.paid > 0 && <Button size="sm" variant="outline" onClick={() => setPay({ direction: 'OUT', amount: String(Math.max(0, -h.body!.left) || ''), method: 'Cash', paidAt: cairoToday(), reference: '' })}><Undo2 className="me-1 h-4 w-4" /> {L('Give money back', 'رجّع فلوس')}</Button>}
            {h.body?.number && <a href={`/reports/event-invoice/${id}`} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center rounded-md border border-slate-200 px-3 text-sm"><Printer className="me-1 h-4 w-4" /> {L('Print the invoice', 'اطبع الفاتورة')}</a>}
            {live && mayEdit && h.amount !== null && <Button size="sm" variant="ghost" onClick={start}><Pencil className="me-1 h-4 w-4" /> {L('Edit', 'عدّل')}</Button>}
          </div>
          {h.kind !== 'FAMILY' && h.amount !== null && <HostList id={id} mayEdit={mayEdit && live} onChanged={onChanged} />}
        </>
      )}
      {sent && (
        <div className="space-y-2 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-900">
          <p>{L('The offer is ready. When they press «I accept», the event is agreed by itself.', 'العرض جاهز. أول ما يدوسوا «موافق» الفعالية بتتأكد لوحدها.')}</p>
          <div className="flex flex-wrap gap-2"><a href={sent.whatsapp} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md bg-emerald-600 px-3 font-semibold text-white">{L('Send on WhatsApp', 'ابعته على واتساب')}</a><Button variant="outline" onClick={() => { navigator.clipboard?.writeText(sent.link); notify.success(L('Copied', 'اتنسخ')) }}>{L('Copy the link', 'انسخ اللينك')}</Button></div>
        </div>
      )}
      <Dialog open={!!form} onOpenChange={(o) => !o && setForm(null)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader><DialogTitle>{L('Private event', 'فعالية خاصة')}</DialogTitle></DialogHeader>
          {form && <HostFields v={form} set={(p) => setForm({ ...form, ...p })} fixed={out} />}
          <p className="text-xs text-slate-500">{L('Guests come free by the event link. It never shows on the families’ page or the website.', 'المعازيم بييجوا مجانًا بلينك الفعالية. ومش بتظهر للعيلات ولا على الموقع.')}</p>
          <div className="flex justify-end"><Button disabled={run.isPending || !form || form.name.trim().length < 2} onClick={() => run.mutate({ url: `/api/events/${id}/host`, method: 'PUT', body: hostBody(form!) })}>{L('Save', 'احفظ')}</Button></div>
        </DialogContent>
      </Dialog>
      <Dialog open={!!pay} onOpenChange={(o) => !o && setPay(null)}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>{pay?.direction === 'OUT' ? L('Money we give back', 'فلوس بنرجّعها') : L('Money we got', 'فلوس استلمناها')}</DialogTitle></DialogHeader>
          {pay && (
            <div className="grid grid-cols-2 gap-2">
              <label className="block"><span className={lab}>{L('Amount', 'المبلغ')}</span><Input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} /></label>
              <div><span className={lab}>{L('Method', 'طريقة الدفع')}</span><PaymentMethodSelect value={pay.method} onValueChange={(method) => setPay({ ...pay, method })} /></div>
              <div><span className={lab}>{L('Date', 'التاريخ')}</span><DateInput value={pay.paidAt} onChange={(e) => setPay({ ...pay, paidAt: e.target.value })} /></div>
              <label className="block"><span className={lab}>{L('Reference (optional)', 'رقم العملية (اختياري)')}</span><Input dir="ltr" value={pay.reference} maxLength={120} onChange={(e) => setPay({ ...pay, reference: e.target.value })} /></label>
            </div>
          )}
          <div className="flex justify-end"><Button disabled={run.isPending || !(Number(pay?.amount) > 0)} onClick={() => run.mutate({ url: `/api/events/${id}/host/payments`, method: 'POST', body: JSON.stringify({ ...pay, amount: Number(pay!.amount), reference: pay!.reference || null }) })}>{L('Save', 'احفظ')}</Button></div>
        </DialogContent>
      </Dialog>
    </section>
  )
}

const Num = ({ label, value, tone }: { label: string; value: string; tone?: string }) => <div className="rounded-xl bg-slate-50 p-2"><p className="text-xs text-slate-500">{label}</p><p className={`text-base font-bold ${tone ?? 'text-slate-900'}`}>{value}</p></div>

function AccountCard({ id }: { id: string }) {
  const qc = useQueryClient()
  const key = ['event-money', id]
  const { data: a, error } = useQuery({ queryKey: key, queryFn: () => fetchApi<Account>(`/api/events/${id}/money`) })
  const [picked, setPicked] = useState('')
  const [budget, setBudget] = useState<string | null>(null)
  const run = useMutation({
    mutationFn: ({ method, body }: { method: string; body: unknown }) => fetchApi<Account>(`/api/events/${id}/money`, { method, body: JSON.stringify(body) }),
    onSuccess: (r) => { qc.setQueryData(key, r); setPicked(''); setBudget(null); notify.success(L('Saved', 'اتحفظ')) }, onError: (e: Error) => notify.error(e.message),
  })
  if (!a) return error ? <p className="text-sm text-slate-500">{(error as Error).message}</p> : null
  return (
    <section className={card}>
      <h3 className="flex items-center gap-1 text-sm font-semibold text-slate-900"><FileText className="h-4 w-4" /> {L('The account', 'حساب الفعالية')}</h3>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        <Num label={L('Came in', 'دخلت')} value={money(a.income)} />
        <Num label={L('Cost', 'التكلفة')} value={money(a.cost)} />
        <Num label={a.profit >= 0 ? L('Profit', 'الربح') : L('Loss', 'الخسارة')} value={money(Math.abs(a.profit))} tone={a.profit >= 0 ? 'text-emerald-700' : 'text-rose-700'} />
        <Num label={L(`Joined within ${a.joinDays} days`, `انضموا خلال ${a.joinDays} يوم`)} value={L(`${a.joined} of ${a.came}`, `${a.joined} من ${a.came}`)} />
      </div>
      <p className="text-xs text-slate-500">{L(`Cost = things ${money(a.expenses)} + team ${money(a.team)}.`, `التكلفة = حاجات ${money(a.expenses)} + أجر الفريق ${money(a.team)}.`)} {a.partners ? (a.partners > 0 ? L(`Partners pay us ${money(a.partners)} (inside «came in»).`, `الشركا عليهم لينا ${money(a.partners)} (جوه «دخلت»).`) : L(`Partners take ${money(-a.partners)} (inside the cost).`, `الشركا ليهم ${money(-a.partners)} (جوه التكلفة).`)) : ''} {a.costFrom === 'PLANNED' ? L('An estimate from the template: tie the real expenses to see the truth.', 'تقدير من القالب: اربط المصاريف الحقيقية علشان تشوف الرقم الصح.') : a.costFrom === 'TYPED' ? L('Typed by hand.', 'مكتوبة بالإيد.') : ''}</p>
      <div className="flex flex-wrap items-center gap-2 text-sm">
        {budget === null ? <>
          <span className={a.over ? 'font-semibold text-rose-700' : 'text-slate-700'}>{a.budget === null ? L('No budget set', 'مفيش ميزانية متحددة') : a.over ? L(`Over the budget of ${money(a.budget)} by ${money(-a.left!)}`, `عدّت الميزانية ${money(a.budget)} بـ ${money(-a.left!)}`) : L(`Budget ${money(a.budget)}, ${money(a.left!)} left`, `الميزانية ${money(a.budget)}، باقي ${money(a.left!)}`)}</span>
          {a.canBudget && <Button size="sm" variant="ghost" onClick={() => setBudget(String(a.budget ?? ''))}><Pencil className="me-1 h-4 w-4" /> {L('Budget', 'الميزانية')}</Button>}
        </> : <>
          <Input className="w-32" inputMode="decimal" aria-label={L('Budget', 'الميزانية')} value={budget} onChange={(e) => setBudget(e.target.value)} />
          <Button size="sm" disabled={run.isPending} onClick={() => run.mutate({ method: 'PUT', body: { budget: budget.trim() === '' ? null : Math.max(0, Number(budget) || 0) } })}>{L('Save', 'احفظ')}</Button>
        </>}
      </div>
      {(a.linked.length > 0 || a.canLink) && (
        <div className="space-y-1">
          <p className="text-xs font-medium text-slate-600">{L('Its expenses', 'مصاريفها')}{a.linked.length ? ` (${a.linked.length})` : ''}</p>
          {a.linked.map((x) => <div key={x.id} className="flex items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1 text-sm"><span className="min-w-0 truncate">{x.title}{x.isApproved ? '' : ` · ${L('waits for approval (not counted)', 'مستني موافقة (مش محسوب)')}`}</span><span className="flex shrink-0 items-center gap-1">{money(x.amount)}{a.canLink && <button type="button" className="min-h-8 px-2 text-xs text-rose-700" onClick={() => run.mutate({ method: 'POST', body: { expenseId: x.id, link: false } })}>{L('Untie', 'فك')}</button>}</span></div>)}
          {a.canLink && (a.pickable.length ? (
            <div className="flex gap-2">
              <select className="h-10 min-w-0 flex-1 rounded-lg border border-slate-200 bg-white px-2 text-sm" aria-label={L('Choose an expense', 'اختار مصروف')} value={picked} onChange={(e) => setPicked(e.target.value)}><option value="">{L('Tie an expense…', 'اربط مصروف…')}</option>{a.pickable.map((x) => <option key={x.id} value={x.id}>{x.title} · {money(x.amount)} · {dayText(x.date.slice(0, 10))}</option>)}</select>
              <Button size="sm" className="h-10" disabled={!picked || run.isPending} onClick={() => run.mutate({ method: 'POST', body: { expenseId: picked, link: true } })}>{L('Tie', 'اربط')}</Button>
            </div>
          ) : <p className="text-xs text-slate-500">{L('Write its expenses in the expense ledger, then tie them here.', 'سجّل مصاريفها في مصاريف التشغيل، وبعدها اربطها هنا.')}</p>)}
        </div>
      )}
      {a.joined > 0 && a.cost > a.income && <p className="rounded-xl bg-sky-50 p-2 text-xs text-sky-900">{L(`Each new student cost ${money(Math.round((a.cost - a.income) / a.joined))}.`, `كل طالب جديد كلّف ${money(Math.round((a.cost - a.income) / a.joined))} (${arCount(a.joined, AR_NOUN.student)}).`)}</p>}
    </section>
  )
}
