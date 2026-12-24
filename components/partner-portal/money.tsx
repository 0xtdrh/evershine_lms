'use client'

/**
 * Partners B2: the money screen of the portal (the body's manager). One number at the top (what is open between us),
 * the statements, and inside a statement: how it was computed, «I have an objection», and the transfer picture.
 */
import { accountRows, type PublicPaymentAccount } from '@/lib/fees/payment-details'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ChevronLeft, FileWarning, Upload } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { PORTAL_STATE_LABELS, PROOF_MAX_BYTES, PROOF_TYPES, type PortalState } from '@/lib/partner-portal/money-rules'
import { methodLabel } from '@/lib/fees/method-label'
import { dayText, Empty, Failed, get, Loading, send } from './bits'

type Side = { who: 'YOU_PAY' | 'YOU_GET' | 'EVEN'; amount: number }
interface Card { id: string; number: string; from: string | null; to: string | null; place: string | null; state: PortalState | null; total: Side; rest: Side; autoApproveOn: string | null; late: boolean }
interface List { branches?: { place: string | null; rest: Side }[]; balance: Side; toReview: number; statements: Card[]; newGroupsStopped: boolean; autoApproveDays: number }
interface One extends Card {
  lines: { en: string; ar: string; quantity: number | null; rate: number | null; amount: number; youPay: boolean; reason?: string | null }[]
  period: Side; previous: Side
  payments: { id: string; youPaid: boolean; amount: number; method: string; paidOn: string | null; receipt?: string | null; receivedAt?: string | null; canConfirm?: boolean }[]
  accounts?: PublicPaymentAccount[]
  objections: { id: string; text: string; open: boolean; answer: string | null; at: string }[]
  proofs: { id: string; amount: number; method: string; paidOn: string; status: string; note: string | null }[]
  canObject: boolean; canProof: boolean
}

const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const sideText = (s: Side) => (s.who === 'EVEN' ? L('Nothing open', 'مفيش حاجة مفتوحة') : s.who === 'YOU_PAY' ? L('You pay', 'عليك') : L('You receive', 'ليك'))
const TONE: Record<PortalState, 'wait' | 'bad' | 'good' | 'off' | 'neutral'> = { REVIEW: 'wait', OBJECTED: 'bad', DUE: 'neutral', PARTLY: 'wait', PAID: 'good', MOVED: 'off' }
const METHODS = [{ v: 'Bank Transfer', ar: 'تحويل بنكي' }, { v: 'InstaPay', ar: 'إنستاباي' }, { v: 'Wallet', ar: 'محفظة موبايل' }, { v: 'Cash', ar: 'كاش' }]

function BigSide({ s, label }: { s: Side; label: string }) {
  return (
    <div className="rounded-2xl border border-slate-200 bg-white p-4">
      <p className="text-xs text-slate-500">{label}</p>
      <p className={`mt-1 text-2xl font-bold tabular-nums ${s.who === 'YOU_PAY' ? 'text-rose-700' : s.who === 'YOU_GET' ? 'text-emerald-700' : 'text-slate-900'}`}>{s.who === 'EVEN' ? '0' : egp(s.amount)}</p>
      <p className="text-xs font-semibold text-slate-600">{sideText(s)}</p>
    </div>
  )
}

export function MoneyScreen({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const [open, setOpen] = useState<string | null>(null)
  const q = useQuery({ queryKey: ['pp-money', as], queryFn: () => get<List>('/api/partner-portal/money', as) })
  if (open) return <StatementView as={as} id={open} back={() => setOpen(null)} />
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Money between us', 'الفلوس بيننا')}</h2>
      <BigSide s={d.balance} label={L('Open now (approved statements)', 'المفتوح دلوقتي (الكشوف المعتمدة)')} />
      {/* S2422 (owner 24/12): one view for the management — open per branch; print it as one sheet */}
      {!!d.branches?.length && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white" data-testid="pp-branches">
          <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-3 py-2">
            <h3 className="text-sm font-bold text-slate-900">{L('By branch', 'حسب الفرع')}</h3>
            <button type="button" onClick={() => window.print()} className="text-xs font-semibold text-blue-700 print:hidden">{L('Print / PDF', 'اطبع / PDF')}</button>
          </div>
          <ul className="divide-y divide-slate-100">
            {d.branches.map((b, i) => <li key={i} className="flex items-center justify-between gap-3 px-3 py-2 text-sm"><span className="text-slate-700">{b.place ?? L('All branches together', 'كل الفروع مع بعض')}</span><span className="font-semibold tabular-nums text-slate-900">{b.rest.who === 'EVEN' ? L('Even', 'متساوي') : `${b.rest.who === 'YOU_PAY' ? L('You pay', 'عليك') : L('You receive', 'ليك')} ${egp(b.rest.amount)}`}</span></li>)}
          </ul>
        </section>
      )}
      {d.newGroupsStopped && <p className="rounded-2xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">{L('New groups are stopped until the late statement is paid.', 'الجروبات الجديدة موقوفة لحد ما الكشف المتأخر يتدفع.')}</p>}
      {d.toReview > 0 && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{L(`${d.toReview} statement(s) to review. With no objection in ${d.autoApproveDays} days it is approved.`, `${d.toReview} كشف مستني مراجعتك. لو مفيش اعتراض خلال ${arCount(d.autoApproveDays, AR_NOUN.day)} بيتعتمد.`)}</p>}
      {!d.statements.length ? <Empty>{L('No statements yet', 'لسه مفيش كشوف حساب')}</Empty> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {d.statements.map((s) => (
            <li key={s.id}>
              <button type="button" onClick={() => setOpen(s.id)} className="flex w-full items-center justify-between gap-3 px-3 py-3 text-start hover:bg-slate-50">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{s.from && s.to ? `${dayText(s.from, locale)} ← ${dayText(s.to, locale)}` : s.number}</p>
                  <p className="truncate text-xs text-slate-500">{[s.number, s.place].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="shrink-0 text-end">
                  <p className="text-sm font-bold tabular-nums text-slate-900">{egp(s.total.amount)}</p>
                  <div className="mt-0.5 flex items-center justify-end gap-1">
                    {s.late && <StatusPill tone="bad">{L('Late', 'متأخر')}</StatusPill>}
                    {s.state && <StatusPill tone={TONE[s.state]}>{L(PORTAL_STATE_LABELS[s.state].en, PORTAL_STATE_LABELS[s.state].ar)}</StatusPill>}
                  </div>
                </div>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

function StatementView({ as, id, back }: { as: string | null; id: string; back: () => void }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pp-statement', as, id], queryFn: () => get<One>(`/api/partner-portal/money/${id}`, as) })
  const [objecting, setObjecting] = useState(false)
  const [text, setText] = useState('')
  const [paying, setPaying] = useState(false)
  const [pay, setPay] = useState({ amount: '', method: METHODS[0].v, paidOn: '', reference: '' })
  const [file, setFile] = useState<File | null>(null)
  const done = (m: string) => { notify.success(m); setObjecting(false); setPaying(false); setText(''); setFile(null); qc.invalidateQueries({ queryKey: ['pp-statement', as, id] }); qc.invalidateQueries({ queryKey: ['pp-money', as] }) }
  const fail = (e: unknown) => { const m = e instanceof Error ? e.message : ''; notify.error(m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m || L('Something went wrong', 'حصلت مشكلة')) }
  const object = useMutation({ mutationFn: () => send(`/api/partner-portal/money/${id}`, as, 'POST', { action: 'object', text }), onSuccess: () => done(L('Your objection reached us', 'اعتراضك وصلنا')), onError: fail })
  const received = useMutation({ mutationFn: (paymentId: string) => send(`/api/partner-portal/money/${id}`, as, 'POST', { action: 'received', paymentId }), onSuccess: () => done(L('Thank you — we were told', 'شكراً — اتبلّغنا')), onError: fail })
  const proof = useMutation({
    mutationFn: async () => {
      if (!file) throw new Error('Choose the picture of the transfer · اختار صورة التحويل')
      if (!PROOF_TYPES.includes(file.type)) throw new Error('A picture (JPG / PNG / WebP) or a PDF only · صورة (JPG / PNG / WebP) أو PDF بس')
      if (file.size > PROOF_MAX_BYTES) throw new Error('The file is above 3 MB · الملف أكبر من 3 ميجا')
      const bytes = new Uint8Array(await file.arrayBuffer())
      let bin = ''
      for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
      return send(`/api/partner-portal/money/${id}`, as, 'POST', { action: 'proof', amount: Number(pay.amount), method: pay.method, paidOn: pay.paidOn, reference: pay.reference, fileName: file.name, mime: file.type, file: btoa(bin) })
    },
    onSuccess: () => done(L('Sent. We will check it and confirm.', 'اتبعت. هنراجعها ونأكد.')), onError: fail,
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const s = q.data
  return (
    <div className="space-y-3">
      <button type="button" onClick={back} className="inline-flex items-center gap-1 text-sm font-semibold text-blue-700"><ChevronLeft className="h-4 w-4 rtl:rotate-180" />{L('All statements', 'كل الكشوف')}</button>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{s.from && s.to ? `${dayText(s.from, locale)} ← ${dayText(s.to, locale)}` : s.number}</h2>
        {s.state && <StatusPill tone={TONE[s.state]}>{L(PORTAL_STATE_LABELS[s.state].en, PORTAL_STATE_LABELS[s.state].ar)}</StatusPill>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs text-slate-500">{[s.number, s.place].filter(Boolean).join(' · ')}</p>
        {/* S817: the statement as a PDF from the portal itself */}
        <a href={`/partner/statement/${s.id}${as ? `?as=${encodeURIComponent(as)}` : ''}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1 rounded-lg border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800" data-testid="pp-statement-pdf">{L('Print / PDF', 'اطبع / PDF')}</a>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <BigSide s={s.total} label={L('Total of this statement', 'إجمالي الكشف')} />
        <BigSide s={s.rest} label={L('Still open', 'الباقي')} />
      </div>
      {s.autoApproveOn && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{L(`Review it. With no objection it is approved on ${dayText(s.autoApproveOn, locale)}.`, `راجعه. لو مفيش اعتراض هيتعتمد يوم ${dayText(s.autoApproveOn, locale)}.`)}</p>}

      <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
        <h3 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">{L('How it was computed', 'اتحسب إزاي')}</h3>
        {!s.lines.length ? <p className="px-3 py-3 text-sm text-slate-500">{L('No lines', 'مفيش بنود')}</p> : (
          <ul className="divide-y divide-slate-100">
            {s.lines.map((l, i) => (
              <li key={i} className="flex items-start justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="text-sm text-slate-900">{L(l.en, l.ar)}</p>
                  {l.quantity != null && l.rate != null && <p className="text-xs tabular-nums text-slate-500">{l.quantity.toLocaleString('en-US')} × {l.rate.toLocaleString('en-US')}</p>}
                  {l.reason && <p className="text-xs text-slate-500">{l.reason}</p>}
                </div>
                <p className={`shrink-0 text-sm font-semibold tabular-nums ${l.youPay ? 'text-rose-700' : 'text-emerald-700'}`}>{l.youPay ? L('You pay', 'عليك') : L('You receive', 'ليك')} {egp(l.amount)}</p>
              </li>
            ))}
            {s.previous.who !== 'EVEN' && (
              <li className="flex items-center justify-between gap-3 bg-slate-50 px-3 py-2.5 text-sm">
                <span className="text-slate-700">{L('Rest of earlier statements', 'باقي كشوف قبل كده')}</span>
                <span className="font-semibold tabular-nums text-slate-900">{sideText(s.previous)} {egp(s.previous.amount)}</span>
              </li>
            )}
          </ul>
        )}
      </section>

      {s.payments.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h3 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">{L('Payments', 'الدفعات')}</h3>
          <ul className="divide-y divide-slate-100">
            {s.payments.map((p) => (
              <li key={p.id} className="space-y-1.5 px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-700">{p.youPaid ? L('You paid', 'دفعت') : L('We paid you', 'دفعنالكم')} · {L(p.method, methodLabel(p.method, 'ar'))}{p.paidOn ? ` · ${dayText(p.paidOn, locale)}` : ''}</span>
                  <span className="font-semibold tabular-nums text-slate-900">{egp(p.amount)}</span>
                </div>
                {/* S2421: money you paid → a numbered receipt; money we paid → you confirm «received» */}
                <div className="flex flex-wrap items-center gap-2 text-xs">
                  {p.youPaid && p.receipt && <a href={`/partner/receipt/${p.id}${as ? `?as=${encodeURIComponent(as)}` : ''}`} target="_blank" rel="noopener" className="font-semibold text-blue-700 hover:underline" data-testid="pp-receipt">{L(`Receipt ${p.receipt}`, `الإيصال ${p.receipt}`)}</a>}
                  {!p.youPaid && p.receivedAt && <StatusPill tone="good">{L(`Received · ${dayText(p.receivedAt.slice(0, 10), locale)}`, `استلمتوا · ${dayText(p.receivedAt.slice(0, 10), locale)}`)}</StatusPill>}
                  {!p.youPaid && !p.receivedAt && (p.canConfirm
                    ? <Button size="sm" className="h-9" disabled={received.isPending} onClick={() => received.mutate(p.id)} data-testid="pp-received">{L('We received it', 'استلمنا')}</Button>
                    : <StatusPill tone="wait">{L('Waiting for the manager to confirm', 'مستني المدير يأكد الاستلام')}</StatusPill>)}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.proofs.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h3 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">{L('Transfer pictures you sent', 'صور التحويل اللي بعتّها')}</h3>
          <ul className="divide-y divide-slate-100">
            {s.proofs.map((p) => (
              <li key={p.id} className="px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-slate-700">{egp(p.amount)} · {L(p.method, methodLabel(p.method, 'ar'))} · {dayText(p.paidOn, locale)}</span>
                  <StatusPill tone={p.status === 'ACCEPTED' ? 'good' : p.status === 'REJECTED' ? 'bad' : 'wait'}>{p.status === 'ACCEPTED' ? L('Received', 'اتستلمت') : p.status === 'REJECTED' ? L('Not accepted', 'ماتقبلتش') : L('Being checked', 'بتتراجع')}</StatusPill>
                </div>
                {p.note && <p className="mt-1 text-xs text-slate-500">{p.note}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {s.objections.map((o) => (
        <section key={o.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <p className="font-semibold text-slate-900">{L('Your objection', 'اعتراضك')}</p>
          <p className="mt-1 whitespace-pre-wrap text-slate-700">{o.text}</p>
          {o.answer ? <p className="mt-2 whitespace-pre-wrap rounded-xl bg-emerald-50 p-2 text-emerald-900"><span className="font-semibold">{L('TechNova: ', 'TechNova: ')}</span>{o.answer}</p> : <p className="mt-2 text-xs text-amber-700">{L('We are looking at it. The statement waits.', 'بنراجعه. الكشف واقف لحد ما نرد.')}</p>}
        </section>
      ))}

      {s.canObject && !objecting && <Button variant="outline" className="h-11 w-full" onClick={() => setObjecting(true)}><FileWarning className="me-2 h-4 w-4" />{L('I have an objection', 'عندي اعتراض')}</Button>}
      {objecting && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <label className="text-sm font-semibold text-slate-900" htmlFor="pp-objection">{L('What is not right?', 'إيه اللي مش مظبوط؟')}</label>
          <textarea id="pp-objection" value={text} onChange={(e) => setText(e.target.value)} maxLength={2000} rows={4} className="w-full rounded-xl border border-slate-300 p-2 text-sm" />
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={object.isPending || text.trim().length < 5} onClick={() => object.mutate()}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setObjecting(false)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}

      {s.canProof && s.rest.who === 'YOU_PAY' && !paying && <Button className="h-11 w-full" onClick={() => { setPay((p) => ({ ...p, amount: String(s.rest.amount) })); setPaying(true) }}><Upload className="me-2 h-4 w-4" />{L('I paid — send the transfer picture', 'دفعت — ابعت صورة التحويل')}</Button>}
      {paying && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          {/* S818: where to send it (Settings → Payments, the same accounts families see) */}
          {!!s.accounts?.length && (
            <div className="rounded-xl bg-slate-50 p-2 text-xs" data-testid="pp-accounts">
              <p className="mb-1 font-semibold text-slate-800">{L('Send it to', 'ابعتها على')}</p>
              {s.accounts.map((a, i) => <ul key={i} className="mb-1">{accountRows(a).map((r) => <li key={r.label} className="flex justify-between gap-2"><span className="text-slate-500">{r.label}</span><span dir="ltr" className="font-semibold tabular-nums text-slate-900">{r.value}</span></li>)}</ul>)}
            </div>
          )}
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-600">{L('Amount', 'المبلغ')}<Input inputMode="decimal" value={pay.amount} onChange={(e) => setPay({ ...pay, amount: e.target.value })} className="mt-1 h-11" /></label>
            <label className="text-xs text-slate-600">{L('Day', 'اليوم')}<Input type="date" value={pay.paidOn} onChange={(e) => setPay({ ...pay, paidOn: e.target.value })} className="mt-1 h-11" /></label>
            <label className="text-xs text-slate-600">{L('How', 'الطريقة')}
              <select value={pay.method} onChange={(e) => setPay({ ...pay, method: e.target.value })} className="mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-sm">
                {METHODS.map((m) => <option key={m.v} value={m.v}>{L(m.v, m.ar)}</option>)}
              </select>
            </label>
            <label className="text-xs text-slate-600">{L('Reference (optional)', 'رقم العملية (اختياري)')}<Input value={pay.reference} onChange={(e) => setPay({ ...pay, reference: e.target.value })} maxLength={120} className="mt-1 h-11" /></label>
          </div>
          <label className="block text-xs text-slate-600">{L('Picture of the transfer (JPG / PNG / PDF, up to 3 MB)', 'صورة التحويل (JPG / PNG / PDF، لحد 3 ميجا)')}
            <input type="file" accept={PROOF_TYPES.join(',')} onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="mt-1 block w-full text-sm" />
          </label>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={proof.isPending || !file || !pay.paidOn || !(Number(pay.amount) > 0)} onClick={() => proof.mutate()}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setPaying(false)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}
    </div>
  )
}
