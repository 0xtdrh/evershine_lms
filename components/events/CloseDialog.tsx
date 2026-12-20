'use client'

/** S1384: before closing — the money nobody paid, children with no attendance tick, who is still waiting (and telling them about the next event). */
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Loader2, Lock } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { money } from './labels'

interface Open { unpaid: { name: string; left: number; invoiceId: string | null }[]; unpaidTotal: number; noTick: number; children: number; waiting: { families: number; children: number } }
interface Closed { stamps: number; certificates: number; told: number }

export function CloseDialog({ id, onClose, onDone }: { id: string; onClose: () => void; onDone: () => void }) {
  const { data: d, error } = useQuery({ queryKey: ['event-close', id], queryFn: () => fetchApi<Open>(`/api/events/${id}/close`), staleTime: 0 })
  const [tell, setTell] = useState(true)
  const close = useMutation({
    mutationFn: () => fetchApi<Closed>(`/api/events/${id}/close`, { method: 'POST', body: JSON.stringify({ tellWaiting: tell }) }),
    onSuccess: (r) => { notify.success(`${L(`Closed: ${r.stamps} stamps, ${r.certificates} certificates`, `اتقفلت: ${r.stamps} ختم، ${r.certificates} شهادة`)}${r.told ? L(` · ${r.told} waiting families told`, ` · اتبلّغ ${r.told} عيلة كانت مستنية`) : ''}`); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const clean = d && !d.unpaid.length && !d.noTick && !d.waiting.families
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{L('Close the event', 'قفل الفعالية')}</DialogTitle></DialogHeader>
        {!d ? <p className="flex items-center gap-2 text-sm text-slate-500">{error ? (error as Error).message : <><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</>}</p> : (
          <div className="space-y-2 text-sm">
            {clean && <p className="rounded-xl bg-emerald-50 p-3 text-emerald-900">{L('Everything is complete: all paid, attendance ticked, nobody waiting.', 'كله تمام: الكل دافع، والحضور متسجل، ومفيش حد مستني.')}</p>}
            {d.unpaid.length > 0 && (
              <div className="rounded-xl bg-amber-50 p-3 text-amber-900">
                <p className="font-semibold">{L(`${money(d.unpaidTotal)} not paid yet`, `${money(d.unpaidTotal)} لسه مادفعتش`)}</p>
                <ul className="mt-1 max-h-40 space-y-1 overflow-y-auto">{d.unpaid.map((b, i) => <li key={i} className="flex justify-between gap-2"><a href={`/dashboard/fees/${b.invoiceId}`} target="_blank" rel="noreferrer" className="underline">{b.name}</a><span>{money(b.left)}</span></li>)}</ul>
                <p className="mt-1 text-xs">{L('The invoices stay open after closing: you can still collect them.', 'الفواتير بتفضل مفتوحة بعد القفل، وتقدر تحصّلها.')}</p>
              </div>
            )}
            {d.noTick > 0 && <p className="rounded-xl bg-amber-50 p-3 text-amber-900">{L(`${d.noTick} of ${d.children} booked children have no attendance tick: they get no stamp or certificate, and it cannot be ticked after closing.`, `${d.noTick} من ${d.children} حاجزين مش متعلّم إنهم حضروا: مش هياخدوا ختم ولا شهادة، ومش هتقدر تعلّم بعد القفل.`)}</p>}
            {d.waiting.families > 0 && (
              <label className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sky-900">
                <input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={tell} onChange={(x) => setTell(x.target.checked)} />
                <span><b className="block">{L(`${d.waiting.children} children were on the waiting list`, `${arCount(d.waiting.children, AR_NOUN.child)} في قائمة الانتظار`)}</b>{L('Tell their families about the next event that suits them', 'بلّغ عيلاتهم بالفعالية الجاية اللي تناسبهم')}</span>
              </label>
            )}
            <p className="text-xs text-slate-600">{L('Closing gives the stamps and certificates to the children who came and records the team pay. It cannot be undone.', 'القفل بيدّي الأختام والشهادات للي حضروا وبيسجّل أجر الفريق. ومايترجعش.')}</p>
          </div>
        )}
        <div className="mt-2 grid grid-cols-2 gap-2">
          <Button variant="outline" onClick={onClose}>{L('Not now', 'مش دلوقتي')}</Button>
          <Button disabled={!d || close.isPending} onClick={() => close.mutate()}>{close.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : <Lock className="me-1 h-4 w-4" />} {L('Close it', 'اقفلها')}</Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
