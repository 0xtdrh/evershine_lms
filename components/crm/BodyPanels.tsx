'use client'

/** 6-5: inside a school / company file — its deals (manager's stages), price offers (link + opened? + answer), «make it a partner». */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, MessageCircle, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { quoteTotals, type BodyStage, type QuoteLine } from '@/lib/crm/bodies'

type Deal = { id: string; title: string; value: number | null; stage: string | null; chance: number; status: string; expectedAt: string | null }
type Quote = { id: string; number: string; title: string; lines: QuoteLine[]; discount: number; total: number; validUntil: string | null; note: string | null; status: string; sent: boolean; viewedAt: string | null; viewCount: number; decidedName: string | null; decidedNote: string | null; opportunityId: string | null }
const money = (n: number | null) => (n == null ? '—' : `${n.toLocaleString('en-US')} ${L('EGP', 'ج.م')}`)
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
export const QUOTE_STATUS: Record<string, [string, string, string]> = {
  DRAFT: ['Draft', 'مسودة', 'bg-slate-100 text-slate-600'], SENT: ['Sent — not opened', 'اتبعت — لسه ماتفتحش', 'bg-sky-100 text-sky-700'],
  VIEWED: ['Opened', 'اتفتح', 'bg-amber-100 text-amber-800'], ACCEPTED: ['Accepted', 'اتقبل', 'bg-emerald-100 text-emerald-700'], DECLINED: ['Notes / declined', 'ملاحظات / اترفض', 'bg-rose-100 text-rose-700'],
}

export function BodyPanels({ contactId, partnerId, canEdit, canPartner, onChanged }: { contactId: string; partnerId: string | null; canEdit: boolean; canPartner: boolean; onChanged: () => void }) {
  const qc = useQueryClient()
  const { data: deals } = useQuery({ queryKey: ['crm-deals-all'], queryFn: () => fetchApi<{ stages: BodyStage[]; rows: (Deal & { contactId: string })[] }>('/api/crm/deals'), staleTime: 30_000 })
  const { data: closed } = useQuery({ queryKey: ['crm-deals-closed'], queryFn: () => fetchApi<{ rows: (Deal & { contactId: string })[] }>('/api/crm/deals?status=WON'), staleTime: 30_000 })
  const { data: quotes } = useQuery({ queryKey: ['crm-quotes', contactId], queryFn: () => fetchApi<Quote[]>(`/api/crm/contacts/${contactId}/quotes`) })
  const stages = deals?.stages ?? []
  const mine = [...(deals?.rows ?? []), ...(closed?.rows ?? [])].filter((d) => d.contactId === contactId)
  const [deal, setDeal] = useState<Partial<Deal> | null>(null)
  const [quote, setQuote] = useState<Partial<Quote> | null>(null)
  const refresh = () => { qc.invalidateQueries({ queryKey: ['crm-deals-all'] }); qc.invalidateQueries({ queryKey: ['crm-deals-closed'] }); qc.invalidateQueries({ queryKey: ['crm-quotes', contactId] }); onChanged() }
  const saveDeal = useMutation({ mutationFn: (d: Partial<Deal>) => fetchApi(`/api/crm/contacts/${contactId}/deals`, { method: 'POST', body: JSON.stringify(d) }), onSuccess: () => { setDeal(null); refresh(); notify.success(L('Saved', 'اتحفظ')) }, onError: (e: Error) => notify.error(e.message) })
  const close = useMutation({ mutationFn: (v: { id: string; result: 'WON' | 'LOST' }) => fetchApi(`/api/crm/contacts/${contactId}/deals/${v.id}`, { method: 'POST', body: JSON.stringify({ result: v.result }) }), onSuccess: () => { refresh(); notify.success(L('Saved', 'اتحفظ')) }, onError: (e: Error) => notify.error(e.message) })
  const partner = useMutation({ mutationFn: () => fetchApi<{ partnerId: string; made: boolean }>(`/api/crm/contacts/${contactId}/partner`, { method: 'POST' }), onSuccess: (x) => { refresh(); notify.success(x.made ? L('Partner made', 'اتعمل شريك') : L('Linked to the partner', 'اتربط بالشريك')) }, onError: (e: Error) => notify.error(e.message) })
  const send = useMutation({
    mutationFn: (id: string) => fetchApi<{ link: string; whatsapp: string | null }>(`/api/crm/contacts/${contactId}/quotes/${id}/send`, { method: 'POST' }),
    onSuccess: (x) => { refresh(); if (x.whatsapp) window.open(x.whatsapp, '_blank', 'noopener'); else navigator.clipboard?.writeText(x.link).then(() => notify.success(L('Link copied', 'اللينك اتنسخ'))) },
    onError: (e: Error) => notify.error(e.message),
  })
  const stageOf = (k: string | null) => stages.find((s) => s.key === k)

  return (
    <>
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-700">{L('Deals', 'الصفقات')}</h2>
          {canEdit && <button type="button" onClick={() => setDeal({ title: '', stage: stages[0]?.key })} className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-indigo-700"><Plus className="h-4 w-4" />{L('New deal', 'صفقة جديدة')}</button>}
        </div>
        {!mine.length ? <p className="text-sm text-slate-400">{L('No deal yet.', 'لسه مفيش صفقة.')}</p> : mine.map((d) => (
          <div key={d.id} className="space-y-2 rounded-xl border border-slate-100 p-3">
            <div className="flex items-start justify-between gap-2"><p className="font-semibold text-slate-900">{d.title}</p><span className="shrink-0 text-sm font-bold">{money(d.value)}</span></div>
            {d.status === 'OPEN' ? (
              <>
                <div className="flex gap-1 overflow-x-auto pb-1">
                  {stages.map((s) => <button key={s.key} type="button" disabled={!canEdit} onClick={() => saveDeal.mutate({ id: d.id, title: d.title, value: d.value, stage: s.key, expectedAt: d.expectedAt })} className={`min-h-9 shrink-0 rounded-full px-3 text-xs font-semibold ${d.stage === s.key ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'}`}>{L(s.en, s.ar)} · {s.chance}%</button>)}
                </div>
                {canEdit && <div className="flex gap-2"><button disabled={close.isPending} type="button" onClick={() => close.mutate({ id: d.id, result: 'WON' })} className="min-h-10 flex-1 rounded-xl bg-emerald-600 text-sm font-semibold text-white">🏆 {L('Won', 'كسبناها')}</button><button disabled={close.isPending} type="button" onClick={() => close.mutate({ id: d.id, result: 'LOST' })} className="min-h-10 flex-1 rounded-xl border border-slate-200 text-sm font-semibold text-slate-700">✖️ {L('Lost', 'خسرناها')}</button></div>}
              </>
            ) : <p className="text-xs font-semibold text-emerald-700">{d.status === 'WON' ? `🏆 ${L('Won', 'كسبناها')}` : L('Lost', 'خسرناها')}</p>}
            {d.status === 'OPEN' && stageOf(d.stage) == null && <p className="text-xs text-slate-400">{d.stage}</p>}
          </div>
        ))}
        {partnerId ? <Link href={`/dashboard/partners/${partnerId}`} className="inline-flex min-h-10 items-center rounded-xl bg-indigo-50 px-3 text-sm font-semibold text-indigo-700">🤝 {L('Open the partner (contract, deal, places)', 'افتح الشريك (العقد، الاتفاق، الأماكن)')}</Link>
          : canPartner && mine.some((d) => d.status === 'WON') && <button type="button" disabled={partner.isPending} onClick={() => partner.mutate()} className="min-h-11 w-full rounded-xl bg-slate-900 text-sm font-semibold text-white">🤝 {L('Make it a partner (contract, deal, places)', 'اعمله شريك (عقد، اتفاق، أماكن)')}</button>}
      </section>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-sm font-bold text-slate-700">{L('Price offers', 'عروض الأسعار')}</h2>
          {canEdit && <button type="button" onClick={() => setQuote({ title: '', lines: [{ desc: '', qty: 1, price: 0 }], discount: 0, opportunityId: mine.find((d) => d.status === 'OPEN')?.id ?? null })} className="inline-flex min-h-9 items-center gap-1 text-sm font-semibold text-indigo-700"><Plus className="h-4 w-4" />{L('New offer', 'عرض جديد')}</button>}
        </div>
        {!quotes?.length ? <p className="text-sm text-slate-400">{L('No offer yet.', 'لسه مفيش عرض.')}</p> : quotes.map((q) => (
          <div key={q.id} className="space-y-1.5 rounded-xl border border-slate-100 p-3 text-sm">
            <div className="flex flex-wrap items-center gap-2"><span className="font-mono text-xs text-slate-500" dir="ltr">{q.number}</span><span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${QUOTE_STATUS[q.status]?.[2]}`}>{L(QUOTE_STATUS[q.status]?.[0] ?? q.status, QUOTE_STATUS[q.status]?.[1] ?? q.status)}{q.viewCount > 1 ? ` ×${q.viewCount}` : ''}</span><span className="ms-auto font-bold">{money(q.total)}</span></div>
            <p className="font-semibold text-slate-800">{q.title}</p>
            {q.decidedName && <p className="text-slate-600">{q.decidedName}{q.decidedNote ? `: ${q.decidedNote}` : ''}</p>}
            {canEdit && !['ACCEPTED', 'DECLINED'].includes(q.status) && (
              <div className="flex gap-2">
                <button type="button" onClick={() => setQuote(q)} className="min-h-10 rounded-xl border border-slate-200 px-3 text-xs font-semibold text-slate-700">{L('Edit', 'عدّل')}</button>
                <button type="button" disabled={send.isPending} onClick={() => send.mutate(q.id)} className="inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 text-xs font-semibold text-white"><MessageCircle className="h-4 w-4" />{q.sent ? L('Send again', 'ابعته تاني') : L('Send on WhatsApp', 'ابعته واتساب')}</button>
              </div>
            )}
          </div>
        ))}
      </section>

      {deal && (
        <BottomSheet open onClose={() => setDeal(null)} title={L('Deal', 'صفقة')}>
          <div className="space-y-3">
            <label className="block space-y-1 text-sm font-medium text-slate-700">{L('What (e.g. robotics club, 60 students)', 'إيه (مثلاً نادي روبوتكس، 60 طالب)')}<input className={inp} value={deal.title ?? ''} onChange={(e) => setDeal({ ...deal, title: e.target.value })} /></label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Value (EGP)', 'القيمة (ج.م)')}<input type="number" min={0} className={inp} value={deal.value ?? ''} onChange={(e) => setDeal({ ...deal, value: e.target.value ? Number(e.target.value) : null })} /></label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Stage', 'المرحلة')}<select className={inp} value={deal.stage ?? ''} onChange={(e) => setDeal({ ...deal, stage: e.target.value })}>{stages.map((s) => <option key={s.key} value={s.key}>{L(s.en, s.ar)} · {s.chance}%</option>)}</select></label>
            <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Expected to close', 'متوقع تتقفل')}<input type="date" className={inp} value={deal.expectedAt?.slice(0, 10) ?? ''} onChange={(e) => setDeal({ ...deal, expectedAt: e.target.value || null })} /></label>
            <button type="button" disabled={saveDeal.isPending || (deal.title ?? '').trim().length < 2} onClick={() => saveDeal.mutate(deal)} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
          </div>
        </BottomSheet>
      )}
      {quote && <QuoteSheet contactId={contactId} quote={quote} deals={mine.filter((d) => d.status === 'OPEN')} onClose={() => setQuote(null)} onSaved={() => { setQuote(null); refresh() }} />}
    </>
  )
}

function QuoteSheet({ contactId, quote, deals, onClose, onSaved }: { contactId: string; quote: Partial<Quote>; deals: Deal[]; onClose: () => void; onSaved: () => void }) {
  const [q, setQ] = useState(quote)
  const lines = q.lines ?? []
  const t = quoteTotals(lines, q.discount ?? 0)
  const save = useMutation({
    mutationFn: () => fetchApi(q.id ? `/api/crm/contacts/${contactId}/quotes/${q.id}` : `/api/crm/contacts/${contactId}/quotes`, { method: q.id ? 'PATCH' : 'POST', body: JSON.stringify({ title: q.title, lines, discount: q.discount ?? 0, validUntil: q.validUntil?.slice(0, 10) || null, note: q.note || null, opportunityId: q.opportunityId || null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); onSaved() },
    onError: (e: Error) => notify.error(e.message),
  })
  const setLine = (i: number, l: Partial<QuoteLine>) => setQ({ ...q, lines: lines.map((x, j) => (j === i ? { ...x, ...l } : x)) })
  return (
    <BottomSheet open onClose={onClose} title={L('Price offer', 'عرض سعر')} wide>
      <div className="space-y-3">
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Title', 'العنوان')}<input className={inp} value={q.title ?? ''} onChange={(e) => setQ({ ...q, title: e.target.value })} /></label>
        {lines.map((l, i) => (
          <div key={i} className="grid grid-cols-[1fr_4.5rem_6rem_auto] items-end gap-2">
            <input aria-label={L('Item', 'البند')} placeholder={L('Item', 'البند')} className={inp} value={l.desc} onChange={(e) => setLine(i, { desc: e.target.value })} />
            <input aria-label={L('Qty', 'العدد')} type="number" min={0} className={inp} value={l.qty} onChange={(e) => setLine(i, { qty: Number(e.target.value) })} />
            <input aria-label={L('Price', 'السعر')} type="number" min={0} className={inp} value={l.price} onChange={(e) => setLine(i, { price: Number(e.target.value) })} />
            <button type="button" aria-label={L('Remove', 'شيل')} disabled={lines.length < 2} onClick={() => setQ({ ...q, lines: lines.filter((_, j) => j !== i) })} className="grid h-11 w-9 place-items-center text-slate-400 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        <button type="button" onClick={() => setQ({ ...q, lines: [...lines, { desc: '', qty: 1, price: 0 }] })} className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-indigo-700"><Plus className="h-4 w-4" />{L('Add a line', 'ضيف بند')}</button>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Discount (EGP)', 'الخصم (ج.م)')}<input type="number" min={0} className={inp} value={q.discount ?? 0} onChange={(e) => setQ({ ...q, discount: Number(e.target.value) })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Valid until', 'ساري لحد')}<input type="date" className={inp} value={q.validUntil?.slice(0, 10) ?? ''} onChange={(e) => setQ({ ...q, validUntil: e.target.value || null })} /></label>
        </div>
        {deals.length > 0 && <label className="block space-y-1 text-sm font-medium text-slate-700">{L('For the deal', 'للصفقة')}<select className={inp} value={q.opportunityId ?? ''} onChange={(e) => setQ({ ...q, opportunityId: e.target.value || null })}><option value="">—</option>{deals.map((d) => <option key={d.id} value={d.id}>{d.title}</option>)}</select></label>}
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Note for the customer (optional)', 'ملاحظة للعميل (اختياري)')}<textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm" value={q.note ?? ''} onChange={(e) => setQ({ ...q, note: e.target.value })} /></label>
        <p className="flex justify-between rounded-xl bg-slate-50 p-3 font-bold"><span>{L('Total', 'الإجمالي')}</span><span>{money(t.total)}</span></p>
        <button type="button" disabled={save.isPending || (q.title ?? '').trim().length < 2 || lines.some((l) => !l.desc.trim())} onClick={() => save.mutate()} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
        <p className="flex items-center gap-1 text-xs text-slate-500"><Copy className="h-3.5 w-3.5" />{L('After saving, «Send on WhatsApp» makes the link; you see when it is opened and the answer.', 'بعد الحفظ، «ابعته واتساب» بيعمل اللينك؛ وهتعرف إمتى اتفتح والرد.')}</p>
      </div>
    </BottomSheet>
  )
}
