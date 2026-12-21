'use client'

/** S1402 / S1403: the family's events passes and gift tickets — what is left, what to pay, buy a pass, send a gift. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Gift, Loader2, Ticket } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask } from '@/components/ui/confirm-dialog'
import { StatusPill } from '@/components/ui/status-pill'
import { dayText, money } from './labels'

export interface FamilyPass {
  id: string; kind: 'PASS' | 'GIFT'; name: { en: string; ar: string }; count: number; used: number; left: number; price: number; maxTicket: number | null
  validUntil: string; status: string; invoiceId: string | null; mine: boolean
  gift: { forName: string | null; claimed: boolean; given: boolean; event: { id: string; titleEn: string; titleAr: string; slug: string } | null } | null
}
export interface PassData { passes: FamilyPass[]; packs: { key: string; name: { en: string; ar: string }; count: number; price: number; months: number; maxTicket: number | null; perEvent: number }[]; gifts: boolean }

export const usePasses = () => useQuery({ queryKey: ['family-passes'], queryFn: () => fetchApi<PassData>('/api/guardian-portal/events/passes') })
/** The passes this family may book with for this event. */
export const usablePasses = (d: PassData | undefined, eventId: string, today: string) =>
  (d?.passes ?? []).filter((p) => p.mine && p.status === 'ACTIVE' && p.left > 0 && p.validUntil >= today && (p.kind === 'PASS' || p.gift?.event?.id === eventId))

const STATUS = (): Record<string, string> => ({ WAITING: L('Not paid yet', 'لسه ماتدفعش'), ACTIVE: L('Ready', 'جاهز'), USED: L('Used up', 'خلص'), EXPIRED: L('Ended', 'انتهى') })

export function FamilyPasses() {
  const qc = useQueryClient()
  const { data } = usePasses()
  const buy = useMutation({
    mutationFn: (packKey: string) => fetchApi<{ status: string; invoiceId: string | null }>('/api/guardian-portal/events/passes', { method: 'POST', body: JSON.stringify({ action: 'BUY', packKey }) }),
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ['family-passes'] })
      if (r.status === 'ACTIVE') notify.success(L('Paid from your wallet: the pass is ready', 'اتدفع من المحفظة: الكارنيه جاهز'))
      else { notify.success(L('The invoice is ready: pay it and the pass works', 'الفاتورة جاهزة: ادفعها والكارنيه يشتغل')); if (r.invoiceId) window.location.href = `/dashboard/fees?pay=${r.invoiceId}` }
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const shown = (data?.passes ?? []).filter((p) => p.status !== 'EXPIRED' || p.left > 0).slice(0, 8)
  if (!data || (!shown.length && !data.packs.length)) return null
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-1 text-sm font-semibold text-slate-800"><Ticket className="h-4 w-4" /> {L('Events pass and gifts', 'كارنيه الفعاليات والهدايا')}</h2>
      {shown.map((p) => (
        <div key={p.id} className="flex items-start justify-between gap-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <div className="min-w-0">
            <b className="block text-slate-900">{p.kind === 'GIFT' ? '🎁 ' : '🎟️ '}{L(p.name.en, p.name.ar)}</b>
            {p.kind === 'PASS' && <p className="text-xs text-slate-600">{L(`${p.left} of ${p.count} left · until ${dayText(p.validUntil)}`, `فاضل ${p.left} من ${p.count} · لحد ${dayText(p.validUntil)}`)}{p.maxTicket ? L(` · events up to ${money(p.maxTicket)}`, ` · لفعاليات لحد ${money(p.maxTicket)}`) : ''}</p>}
            {p.gift?.given && <p className="text-xs text-slate-600">{L(`For ${p.gift.forName ?? ''}`, `لـ ${p.gift.forName ?? ''}`)} · {p.gift.claimed ? (p.left ? L('they took it', 'خدوها') : L('they booked', 'حجزوا')) : L('not opened yet', 'لسه مافتحوهاش')}</p>}
            {p.gift && !p.gift.given && <p className="text-xs text-emerald-700">{L('A gift for you: book this event and it is paid', 'هدية ليكم: احجز الفعالية دي وهي مدفوعة')}</p>}
          </div>
          <div className="flex shrink-0 flex-col items-end gap-1">
            <StatusPill status={p.status === 'ACTIVE' ? 'ACTIVE' : p.status === 'WAITING' ? 'PENDING' : 'CLOSED'}>{STATUS()[p.status] ?? p.status}</StatusPill>
            {p.status === 'WAITING' && p.invoiceId && <a href={`/dashboard/fees?pay=${p.invoiceId}`} className="text-xs font-semibold text-amber-700 underline">{L(`Pay ${money(p.price)}`, `ادفع ${money(p.price)}`)}</a>}
          </div>
        </div>
      ))}
      {data.packs.map((k) => (
        <div key={k.key} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-dashed border-indigo-300 bg-indigo-50/50 p-3 text-sm">
          <span><b>{L(k.name.en, k.name.ar)}</b> <span className="text-slate-600">· {money(k.price)} · {L(`${money(k.perEvent)} an event, for ${k.months} months`, `${money(k.perEvent)} للفعالية، لمدة ${k.months} شهور`)}</span></span>
          <Button size="sm" disabled={buy.isPending} onClick={async () => { if (await ask(L(`Buy «${k.name.en}» for ${money(k.price)}? Your wallet pays it when it has enough; else you get an invoice.`, `تشتري «${k.name.ar}» بـ ${money(k.price)}؟ المحفظة بتدفعه لو فيها كفاية، وإلا هتطلعلكم فاتورة.`), { yes: L('Buy', 'اشتري') })) buy.mutate(k.key) }}>{buy.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Buy', 'اشتري')}</Button>
        </div>
      ))}
    </section>
  )
}

/** S1403: buy a gift ticket of this event for another family's child; the link goes by WhatsApp. */
export function GiftDialog({ eventId, title, onClose }: { eventId: string; title: string; onClose: () => void }) {
  const qc = useQueryClient()
  const [forName, setForName] = useState('')
  const [message, setMessage] = useState('')
  const [made, setMade] = useState<{ link: string; status: string; invoiceId: string | null } | null>(null)
  const send = useMutation({
    mutationFn: () => fetchApi<{ link: string; status: string; invoiceId: string | null }>('/api/guardian-portal/events/passes', { method: 'POST', body: JSON.stringify({ action: 'GIFT', eventId, forName, message: message || null }) }),
    onSuccess: (r) => { setMade(r); qc.invalidateQueries({ queryKey: ['family-passes'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const wa = made ? `https://wa.me/?text=${encodeURIComponent(L(`A gift for ${forName}: a seat in «${title}» 🎁 ${made.link}`, `هدية لـ${forName}: مكان في «${title}» 🎁 ${made.link}`))}` : ''
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle className="flex items-center gap-1"><Gift className="h-4 w-4" /> {L('A gift ticket', 'تذكرة هدية')}</DialogTitle></DialogHeader>
        {!made ? (
          <div className="space-y-2">
            <p className="text-sm text-slate-600">{L(`A seat in «${title}» for a friend's child. You pay it; their family books it with the link.`, `مكان في «${title}» لطفل صاحبكم. انتو بتدفعوه، وعيلته بتحجز باللينك.`)}</p>
            <label className="block text-sm">{L('The child\'s first name', 'اسم الطفل الأول')}<Input className="mt-1 h-11" maxLength={60} value={forName} onChange={(e) => setForName(e.target.value)} /></label>
            <label className="block text-sm">{L('A word with it (optional)', 'كلمة معاها (اختياري)')}<Textarea className="mt-1" rows={2} maxLength={300} value={message} onChange={(e) => setMessage(e.target.value)} /></label>
            <div className="flex justify-end"><Button disabled={send.isPending || forName.trim().length < 2} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="me-1 h-4 w-4 animate-spin" />}{L('Make the gift', 'اعمل الهدية')}</Button></div>
          </div>
        ) : (
          <div className="space-y-2 text-sm">
            <p className={made.status === 'ACTIVE' ? 'text-emerald-700' : 'text-amber-800'}>{made.status === 'ACTIVE' ? L('Paid from your wallet. Send the link:', 'اتدفعت من المحفظة. ابعت اللينك:') : L('Pay its invoice and the link works. Send it now:', 'ادفع فاتورتها واللينك يشتغل. ابعته دلوقتي:')}</p>
            <div className="flex items-center gap-2 rounded-lg bg-slate-50 p-2"><span dir="ltr" className="min-w-0 flex-1 truncate text-xs">{made.link}</span><Button size="sm" variant="ghost" aria-label={L('Copy', 'انسخ')} onClick={() => { navigator.clipboard?.writeText(made.link); notify.success(L('Copied', 'اتنسخ')) }}><Copy className="h-4 w-4" /></Button></div>
            <div className="flex flex-wrap gap-2">
              <a href={wa} target="_blank" rel="noreferrer" className="inline-flex h-10 items-center rounded-md bg-emerald-600 px-3 font-semibold text-white">{L('Send on WhatsApp', 'ابعتها واتساب')}</a>
              {made.status !== 'ACTIVE' && made.invoiceId && <a href={`/dashboard/fees?pay=${made.invoiceId}`} className="inline-flex h-10 items-center rounded-md border border-amber-300 bg-amber-50 px-3 font-semibold text-amber-800">{L('Pay it', 'ادفعها')}</a>}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
