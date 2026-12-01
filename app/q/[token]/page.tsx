'use client'

/**
 * 6-5: the customer's price-offer page (link sent on WhatsApp, no sign-in). Opening it tells the TechNova person; the
 * customer accepts or sends notes with a name. Printable (A4, light). API /api/public/quotes/[token].
 */
import { use, useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, Printer } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { I18nProvider, L, LanguageSwitch, useI18n } from '@/lib/i18n/client'
import { quoteTotals, type QuoteLine } from '@/lib/crm/bodies'

type Q = { number: string; title: string; lines: QuoteLine[]; discount: number; total: number; validUntil: string | null; note: string | null; status: string; to: string; createdAt: string; expired: boolean; decidedName: string | null }
const money = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const day = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' }) : '')

function View({ token }: { token: string }) {
  const { locale } = useI18n()
  const bi = (m: string) => (m.includes(' · ') ? m.split(' · ')[locale === 'ar' ? 1 : 0] : m)
  const qc = useQueryClient()
  const { data: q, isLoading, error } = useQuery({ queryKey: ['quote', token], queryFn: () => fetchApi<Q>(`/api/public/quotes/${token}`), retry: false })
  const [answer, setAnswer] = useState<'ACCEPT' | 'DECLINE' | null>(null)
  const [name, setName] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  useEffect(() => { if (q) document.title = `${q.number} · TechNova` }, [q])
  const send = async () => {
    setBusy(true); setErr(null)
    try { await fetchApi(`/api/public/quotes/${token}`, { method: 'POST', body: JSON.stringify({ answer, name, note: note || null }) }); qc.invalidateQueries({ queryKey: ['quote', token] }); setAnswer(null) }
    catch (e) { setErr(bi((e as Error).message)) } finally { setBusy(false) }
  }
  const sub = q ? quoteTotals(q.lines, 0).subtotal : 0
  const open = q && !q.expired && !['ACCEPTED', 'DECLINED'].includes(q.status)
  return (
    <div className="keep-light min-h-screen bg-slate-100 px-4 py-4 print:bg-white print:p-0">
      <div className="mx-auto max-w-2xl space-y-4">
        <div className="flex items-center justify-between print:hidden">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/bglogo.png" alt="TechNova" className="h-14 w-auto sm:h-16" />
          <div className="flex items-center gap-2"><button type="button" onClick={() => window.print()} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 text-sm font-semibold text-slate-700"><Printer className="h-4 w-4" />{L('Print', 'اطبع')}</button><LanguageSwitch /></div>
        </div>
        {isLoading && <div className="h-64 animate-pulse rounded-3xl bg-white" />}
        {error && !q && <p className="rounded-3xl bg-white p-8 text-center text-slate-600">{L('This offer was not found.', 'العرض ده مش موجود.')}</p>}
        {q && (
          <article data-document-page className="space-y-5 rounded-3xl bg-white p-5 shadow-sm sm:p-8 print:rounded-none print:shadow-none">
            <header className="flex flex-wrap items-start justify-between gap-3 border-b border-slate-100 pb-4">
              <div>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src="/brand/bglogo.png" alt="TechNova" className="hidden h-16 w-auto print:block" />
                <p className="text-xs font-semibold uppercase tracking-wide text-indigo-600">{L('Price offer', 'عرض سعر')}</p>
                <h1 className="text-xl font-bold text-slate-900">{q.title}</h1>
                <p className="text-sm text-slate-600">{L('To', 'إلى')}: {q.to}</p>
              </div>
              <div className="text-sm text-slate-600 sm:text-end">
                <p className="font-mono font-semibold text-slate-900" dir="ltr">{q.number}</p>
                <p>{day(q.createdAt)}</p>
                {q.validUntil && <p className={q.expired ? 'font-semibold text-rose-600' : ''}>{L('Valid until', 'ساري لحد')} {day(q.validUntil)}</p>}
              </div>
            </header>
            <table className="w-full text-sm">
              <thead><tr className="border-b border-slate-200 text-slate-500"><th className="py-2 text-start font-medium">{L('Item', 'البند')}</th><th className="py-2 text-center font-medium">{L('Qty', 'العدد')}</th><th className="py-2 text-end font-medium">{L('Price', 'السعر')}</th><th className="py-2 text-end font-medium">{L('Total', 'الإجمالي')}</th></tr></thead>
              <tbody>
                {q.lines.map((l, i) => <tr key={i} className="border-b border-slate-100"><td className="py-2 pe-2 text-slate-800">{l.desc}</td><td className="py-2 text-center">{l.qty}</td><td className="py-2 text-end whitespace-nowrap">{money(l.price)}</td><td className="py-2 text-end font-semibold whitespace-nowrap">{money(l.qty * l.price)}</td></tr>)}
              </tbody>
            </table>
            <div className="ms-auto w-full max-w-xs space-y-1 text-sm">
              {q.discount > 0 && <><p className="flex justify-between"><span>{L('Subtotal', 'المجموع')}</span><span>{money(sub)}</span></p><p className="flex justify-between text-emerald-700"><span>{L('Discount', 'الخصم')}</span><span>− {money(q.discount)}</span></p></>}
              <p className="flex justify-between border-t border-slate-200 pt-2 text-lg font-bold text-slate-900"><span>{L('Total', 'الإجمالي')}</span><span>{money(q.total)}</span></p>
            </div>
            {q.note && <p className="whitespace-pre-line rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">{q.note}</p>}
            {q.status === 'ACCEPTED' && <p className="flex items-center gap-2 rounded-2xl bg-emerald-50 p-4 font-semibold text-emerald-800"><Check className="h-5 w-5" />{L(`Accepted by ${q.decidedName}. We will contact you to start.`, `اتقبل من ${q.decidedName}. هنتواصل مع حضرتك علشان نبدأ.`)}</p>}
            {q.status === 'DECLINED' && <p className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">{L('Your notes reached us. Thank you — we will get back to you.', 'ملاحظاتك وصلتنا. شكراً — هنرجعلك.')}</p>}
            {q.expired && <p className="rounded-2xl bg-amber-50 p-4 text-sm text-amber-900">{L('This offer has expired. Ask us for a new one.', 'العرض ده انتهى. اطلب مننا عرض جديد.')}</p>}
            {open && !answer && (
              <div className="grid grid-cols-2 gap-2 print:hidden">
                <button type="button" onClick={() => setAnswer('ACCEPT')} className="min-h-12 rounded-xl bg-emerald-600 font-bold text-white">{L('I accept', 'موافق')}</button>
                <button type="button" onClick={() => setAnswer('DECLINE')} className="min-h-12 rounded-xl border border-slate-200 font-semibold text-slate-700">{L('I have notes', 'عندي ملاحظات')}</button>
              </div>
            )}
            {open && answer && (
              <div className="space-y-2 rounded-2xl border border-slate-200 p-4 print:hidden">
                <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Your name', 'اسم حضرتك')}<input className="h-12 w-full rounded-xl border border-slate-200 px-3" value={name} onChange={(e) => setName(e.target.value)} /></label>
                <label className="block space-y-1 text-sm font-medium text-slate-700">{answer === 'ACCEPT' ? L('A note (optional)', 'ملاحظة (اختياري)') : L('Your notes', 'ملاحظاتك')}<textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3" value={note} onChange={(e) => setNote(e.target.value)} /></label>
                {err && <p role="alert" className="text-sm text-rose-700">{err}</p>}
                <div className="flex gap-2">
                  <button type="button" onClick={() => setAnswer(null)} className="min-h-12 rounded-xl border border-slate-200 px-4 font-semibold text-slate-700">{L('Back', 'رجوع')}</button>
                  <button type="button" disabled={busy || name.trim().length < 2 || (answer === 'DECLINE' && !note.trim())} onClick={send} className={`min-h-12 flex-1 rounded-xl font-bold text-white disabled:opacity-40 ${answer === 'ACCEPT' ? 'bg-emerald-600' : 'bg-slate-900'}`}>{answer === 'ACCEPT' ? L('Confirm acceptance', 'أكّد الموافقة') : L('Send notes', 'ابعت الملاحظات')}</button>
                </div>
              </div>
            )}
          </article>
        )}
      </div>
    </div>
  )
}

export default function QuotePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params)
  return <I18nProvider defaults={{ staff: 'ar', portal: 'ar' }}><View token={token} /></I18nProvider>
}
