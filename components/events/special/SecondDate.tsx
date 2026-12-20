'use client'

/** S1201 — the same event on another day: everything is copied and published; the families who wait hear first. */
import { useState } from 'react'
import { useMutation } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'

export function SecondDate({ id, waiting, onClose }: { id: string; waiting: number; onClose: () => void }) {
  const [date, setDate] = useState('')
  const [tell, setTell] = useState(true)
  const make = useMutation({
    mutationFn: () => fetchApi<{ id: string; told: number }>(`/api/events/${id}/second`, { method: 'POST', body: JSON.stringify({ date, tell }) }),
    onSuccess: (r) => { notify.success(`${L('The second date is published', 'الميعاد التاني اتنشر')}${r.told ? L(` · ${r.told} families told`, ` · اتبلّغ ${arCount(r.told, AR_NOUN.family)}`) : ''}`); window.location.assign(`/dashboard/events?id=${r.id}`) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader><DialogTitle>{L('A second date', 'ميعاد تاني')}</DialogTitle></DialogHeader>
        <p className="text-sm text-slate-600">{L('The times, prices, team and plan are copied; you can edit them after it.', 'المواعيد والأسعار والفريق والخطة بيتنسخوا، وتقدر تعدّلهم بعدها.')}</p>
        <div><span className="mb-1 block text-xs font-medium text-slate-600">{L('The first day', 'أول يوم')}</span><DateInput value={date} onChange={(e) => setDate(e.target.value)} /></div>
        {waiting > 0 && <label className="flex items-start gap-2 rounded-xl bg-sky-50 p-3 text-sm text-sky-900"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={tell} onChange={(e) => setTell(e.target.checked)} /> {L(`Tell the families of the ${waiting} children who wait, before anybody else`, `بلّغ عيلات ${arCount(waiting, AR_NOUN.child)} مستنيين، قبل أي حد`)}</label>}
        <div className="flex justify-end"><Button disabled={!date || make.isPending} onClick={() => make.mutate()}>{L('Make and publish', 'اعمله وانشره')}</Button></div>
      </DialogContent>
    </Dialog>
  )
}
