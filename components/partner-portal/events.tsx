'use client'

/** Events batch 4 (S1233, S1235, S1245): the partner's Events screen — its link, seats, numbers and money in each event, the sponsor's report, and «propose an event». */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Lightbulb, Printer } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { DateInput } from '@/components/ui/date-input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { PARTNER_ROLE_NAME, type EventPartnerRole } from '@/lib/events/partner-rules'
import { bi, dayText, Empty, Failed, get, Loading, Num, send } from './bits'

type Two = { en: string; ar: string }
interface Ev {
  id: string; title: Two; when: Two; status: string; roles: EventPartnerRole[]; link: string | null; seats: number | null; usedSeats: number; holdUntil: string | null; booked: number; brought: number; came: number; views: number; agreed: number | null
  benefits: string[]; names: string[] | null; share: { balance: number; collected: number | null; lines: { label: string; labelAr: string; amount: number; payer: string }[]; settled: boolean } | null; canRate: boolean; myRating: number | null
}
interface Data { events: Ev[]; templates: { id: string; title: Two; summary: { en: string | null; ar: string | null } }[]; proposals: { id: string; title: string; date: string | null; status: string; reply: string | null }[]; canWrite: boolean }

const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج')}`
const failText = (e: unknown) => { const m = e instanceof Error ? e.message : ''; return m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m || L('Something went wrong', 'حصلت مشكلة') }
const lab = 'mb-1 block text-xs font-medium text-slate-600'
const EMPTY = { templateId: '', title: '', date: '', children: '', idea: '' }

export function EventsScreen({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const key = ['pp-events', as]
  const q = useQuery({ queryKey: key, queryFn: () => get<Data>('/api/partner-portal/events', as) })
  const [f, setF] = useState<typeof EMPTY | null>(null)
  const run = useMutation({
    mutationFn: (b: Record<string, unknown>) => send<Data>('/api/partner-portal/events', as, 'POST', b),
    onSuccess: (r) => { qc.setQueryData(key, r); setF(null); notify.success(L('Sent, thank you', 'وصل، شكرًا')) }, onError: (e) => notify.error(failText(e)),
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{L('Events', 'الفعاليات')}</h2>
        <Button size="sm" variant="ghost" className="print:hidden" onClick={() => window.print()}><Printer className="me-1 h-4 w-4" /> {L('Print', 'اطبع')}</Button>
      </div>
      {d.canWrite && !f && <Button className="h-11 w-full print:hidden" onClick={() => setF(EMPTY)}><Lightbulb className="me-1 h-4 w-4" /> {L('Propose an event', 'اقترح فعالية')}</Button>}
      {f && (
        <section className="space-y-3 rounded-2xl border border-blue-200 bg-white p-4">
          {d.templates.length > 0 && <div><span className={lab}>{L('Choose a ready one, or write yours', 'اختار جاهزة، أو اكتب فكرتك')}</span>
            <div className="grid gap-2 sm:grid-cols-2">{d.templates.map((t) => { const on = f.templateId === t.id; return <button key={t.id} type="button" aria-pressed={on} onClick={() => setF({ ...f, templateId: on ? '' : t.id, title: on ? '' : bi(t.title) })} className={`rounded-xl border p-3 text-start text-sm ${on ? 'border-blue-500 bg-blue-50' : 'border-slate-200'}`}><b className="text-slate-900">{bi(t.title)}</b>{(t.summary.ar || t.summary.en) && <span className="line-clamp-2 block text-xs text-slate-600">{L(t.summary.en || t.summary.ar || '', t.summary.ar || t.summary.en || '')}</span>}</button> })}</div></div>}
          <label className="block"><span className={lab}>{L('Name of the event', 'اسم الفعالية')}</span><Input className="h-11" value={f.title} maxLength={120} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
          <div className="grid grid-cols-2 gap-2">
            <div><span className={lab}>{L('A day that suits you', 'يوم يناسبكم')}</span><DateInput value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} /></div>
            <label className="block"><span className={lab}>{L('How many children', 'كام طفل تقريبًا')}</span><Input className="h-11" inputMode="numeric" value={f.children} onChange={(e) => setF({ ...f, children: e.target.value.replace(/\D/g, '') })} /></label>
          </div>
          <label className="block"><span className={lab}>{L('Tell us more', 'احكيلنا أكتر')}</span><Textarea rows={3} maxLength={1500} value={f.idea} onChange={(e) => setF({ ...f, idea: e.target.value })} /></label>
          <div className="flex justify-end gap-2"><Button variant="outline" onClick={() => setF(null)}>{L('Back', 'رجوع')}</Button><Button disabled={run.isPending || f.title.trim().length < 3} onClick={() => run.mutate({ action: 'PROPOSE', templateId: f.templateId || null, title: f.title, date: f.date || null, children: Number(f.children) || null, idea: f.idea || null })}>{L('Send', 'ابعت')}</Button></div>
        </section>
      )}
      {d.proposals.map((p) => (
        <div key={p.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm print:hidden">
          <span><b className="text-slate-900">💡 {p.title}</b>{p.date ? ` · ${dayText(p.date, locale)}` : ''}{p.reply && <span className="block text-slate-600">{p.reply}</span>}</span>
          <StatusPill status={p.status === 'NEW' ? 'PENDING' : p.status === 'ACCEPTED' ? 'DONE' : 'CANCELLED'}>{p.status === 'NEW' ? L('We are looking at it', 'بنراجعه') : p.status === 'ACCEPTED' ? L('Agreed', 'اتوافق') : L('Not this time', 'مش المرة دي')}</StatusPill>
        </div>
      ))}
      {!d.events.length && <Empty>{L('No events together yet. Propose the first one!', 'مفيش فعاليات مع بعض لسه. اقترح أول واحدة!')}</Empty>}
      {d.events.map((e) => {
        const sponsor = e.roles.includes('SPONSOR')
        return (
          <section key={e.id} className="break-inside-avoid space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
            <div className="flex items-start justify-between gap-2">
              <div><b className="text-slate-900">{bi(e.title)}</b><p className="text-sm text-slate-600">{bi(e.when)}</p><p className="text-xs text-slate-500">{e.roles.map((r) => `${PARTNER_ROLE_NAME[r].icon} ${bi(PARTNER_ROLE_NAME[r])}`).join(' · ')}</p></div>
              <StatusPill status={e.status === 'PUBLISHED' ? 'ACTIVE' : e.status}>{e.status === 'PUBLISHED' ? L('Coming', 'جاية') : e.status === 'DONE' ? L('Done', 'خلصت') : L('Cancelled', 'اتلغت')}</StatusPill>
            </div>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Num label={sponsor ? L('Saw the event page', 'شافوا صفحة الفعالية') : L('Opened your link', 'فتحوا اللينك بتاعكم')} value={e.views} />
              <Num label={L('Children booked', 'أطفال حجزوا')} value={e.booked} />
              <Num label={L('Booked through you', 'حجزوا عن طريقكم')} value={e.brought} />
              <Num label={L('Came', 'حضروا')} value={e.came} />
            </div>
            {e.seats !== null && <p className="text-sm text-slate-700">🪑 {L(`${e.usedSeats} of your ${e.seats} kept seats used`, `اتستخدم ${e.usedSeats} من ${e.seats} مقعد محجوزين لكم`)}{e.holdUntil ? ` · ${L('kept until', 'محجوزين لحد')} ${dayText(e.holdUntil, locale)}` : ''}</p>}
            {e.agreed !== null && <p className="text-sm text-slate-700">✅ {L(`${e.agreed} families agreed to hear from you. Ask us and we connect you.`, `${e.agreed} عيلة وافقت تسمع منكم. كلّمونا ونوصّلكم بيهم.`)}</p>}
            {e.benefits.length > 0 && <div className="text-sm text-slate-700"><b>{L('Your package', 'الباقة بتاعتكم')}</b><ul className="list-disc ps-5">{e.benefits.map((b) => <li key={b}>{b}</li>)}</ul></div>}
            {e.names && <details className="text-sm"><summary className="min-h-10 cursor-pointer py-2 text-blue-700">{L('Names for the gate today', 'أسماء للبوابة النهارده')} ({e.names.length})</summary><p className="text-slate-700">{e.names.join('، ')}</p></details>}
            {e.share && (
              <div className="rounded-xl bg-slate-50 p-3 text-sm">
                {e.share.collected !== null && <p className="flex justify-between gap-2"><span>{L('Families pay you', 'العيلات بتدفع لكم')}</span><span>{egp(e.share.collected)}</span></p>}
                {e.share.lines.map((l) => <p key={l.label} className="flex justify-between gap-2 text-slate-700"><span>{L(l.label, l.labelAr)}</span><span dir="ltr">{l.payer === 'PARTNER' ? '−' : '+'}{egp(l.amount)}</span></p>)}
                <p className="mt-1 border-t border-slate-200 pt-1 font-semibold text-slate-900">{e.share.balance > 0 ? L(`You pay TechNova ${egp(e.share.balance)}`, `عليكم لـ TechNova ${egp(e.share.balance)}`) : e.share.balance < 0 ? L(`TechNova pays you ${egp(-e.share.balance)}`, `لكم عند TechNova ${egp(-e.share.balance)}`) : L('Nothing to pay', 'مفيش حاجة على حد')}</p>
                <p className="text-xs text-slate-500">{e.share.settled ? L('It is in your statement.', 'موجود في كشف حسابكم.') : L('Goes into your statement after the event.', 'بيدخل في كشف حسابكم بعد الفعالية.')}</p>
              </div>
            )}
            {e.link && e.status === 'PUBLISHED' && <Button variant="outline" className="h-11 w-full print:hidden" onClick={() => { navigator.clipboard?.writeText(`${window.location.origin}/s/${e.link}`); notify.success(L('Copied: send it to your families', 'اتنسخ: ابعته للعيلات عندكم')) }}><Copy className="me-1 h-4 w-4" /> {L('Copy your link for families', 'انسخ لينكم للعيلات')}</Button>}
            {(e.canRate || e.myRating) && <div className="flex flex-wrap items-center gap-2 text-sm print:hidden"><span className="text-slate-600">{L('How was it with us?', 'الشغل معانا كان إزاي؟')}</span><span dir="ltr">{[1, 2, 3, 4, 5].map((n) => <button key={n} type="button" disabled={!e.canRate || run.isPending} aria-label={L(`${n} of 5`, `${n} من 5`)} className={`min-h-11 px-1 text-2xl ${(e.myRating ?? 0) >= n ? '' : 'opacity-30 grayscale'}`} onClick={() => run.mutate({ action: 'RATE', eventId: e.id, rating: n })}>⭐</button>)}</span></div>}
          </section>
        )
      })}
    </div>
  )
}
