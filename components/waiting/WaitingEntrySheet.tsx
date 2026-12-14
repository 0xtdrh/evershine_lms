'use client'

/**
 * One child in the waiting list (docs/design-waiting-list.md, «ورقة الطفل»): where he came from, the seat kept for him with
 * the family's answer, what happened so far, and «out of the list» with a reason. On a phone it opens from the bottom.
 */

import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { LEAVE_REASONS, leaveText, sourceText, STAFF_LEAVE_REASONS, type LeaveReason } from '@/lib/waiting/rules'

export interface SheetEntry { id: string; name: string; line: string; group: string | null; offerUntil: string | null; leaving?: boolean }
interface Log { source: [string, string] | null; events: { id: string; kind: string; at: string; by: string | null; detail: { reason?: string; source?: string; until?: string; note?: string } | null }[] }

const KIND: Record<string, () => string> = {
  JOIN: () => L('Joined the list', 'دخل القايمة'),
  OFFER: () => L('A seat was offered', 'اتعرض عليه مكان'),
  TAKE: () => L('Took the seat', 'خد المكان'),
  ASK: () => L('The family asked to start with the recorded course', 'العيلة عايزة تبدأ بالكورس المسجّل'),
  REFUSE: () => L('Left the seat, kept his place in line', 'ساب المكان ودوره محفوظ'),
  SKIP: () => L('Not chosen for a new group, kept his place in line', 'ماتختارش لجروب جديد ودوره محفوظ'),
  MISS: () => L('No answer, kept his place in line', 'ماردش ودوره محفوظ'),
  PLACE: () => L('Added to a group', 'اتضاف لجروب'),
  LEAVE: () => L('Left the list', 'خرج من القايمة'),
  MOVE: () => L('His group closed: he waits for the next one', 'جروبه اتقفل: مستني اللي بعده'),
  BACK: () => L('Back in the list', 'رجع القايمة'),
}
const when = (d: string) => new Date(d).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })
const pair = (p: readonly [string, string] | null) => (p ? L(p[0], p[1]) : '')

export function WaitingEntrySheet({ entry, canEdit, onClose, onDone }: { entry: SheetEntry | null; canEdit: boolean; onClose: () => void; onDone: () => void }) {
  useI18n()
  const [leaving, setLeaving] = useState(false)
  const log = useQuery({ queryKey: ['waiting-entry', entry?.id], queryFn: () => fetchApi<Log>(`/api/waiting-list/entries/${entry!.id}`), enabled: !!entry })
  const send = useMutation({
    mutationFn: (b: { offer: 'TAKE' | 'LEAVE' } | { status: 'CANCELLED'; reason: LeaveReason }) => fetchApi(`/api/waiting-list/entries/${entry!.id}`, { method: 'PATCH', body: JSON.stringify(b) }),
    onSuccess: (_r, b) => {
      notify.success('status' in b ? L('Out of the waiting list', 'خرج من قايمة الانتظار') : b.offer === 'TAKE' ? L('Added to the group', 'اتضاف للجروب') : L('The seat goes to the next family', 'المكان راح للعيلة اللي بعده'))
      close(); onDone()
    },
    onError: (e: Error) => { notify.error(e.message); onDone() },
  })
  const close = () => { setLeaving(false); onClose() }
  const open = entry && entry.offerUntil && new Date(entry.offerUntil) > new Date() ? entry : null
  const showReasons = leaving || !!entry?.leaving

  return (
    <Dialog open={!!entry} onOpenChange={(o) => !o && close()}>
      <DialogContent className="max-h-[85vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{entry?.name}</DialogTitle>
          <DialogDescription>{entry?.line}</DialogDescription>
        </DialogHeader>

        {open && (
          <div className="space-y-3 rounded-xl border border-emerald-200 bg-emerald-50 p-3" data-testid="kept-seat">
            <p className="text-sm font-semibold text-emerald-900">{L(`A seat is kept in ${open.group ?? ''}`, `فيه مكان محجوز في ${open.group ?? ''}`)}</p>
            <p className="text-xs text-emerald-800">{L('Until', 'لحد')} {when(open.offerUntil!)}</p>
            {canEdit && (
              <div className="flex gap-2">
                <Button className="min-h-11 flex-1" disabled={send.isPending} onClick={() => send.mutate({ offer: 'TAKE' })}>{L('The family takes it', 'العيلة عايزاه')}</Button>
                <Button variant="outline" className="min-h-11 flex-1" disabled={send.isPending} onClick={() => send.mutate({ offer: 'LEAVE' })}>{L('Not this one', 'مش مناسب')}</Button>
              </div>
            )}
          </div>
        )}

        {showReasons && canEdit ? (
          <section>
            <h3 className="mb-2 text-sm font-semibold">{L('Why does he leave the list?', 'خارج من القايمة ليه؟')}</h3>
            <div className="grid grid-cols-2 gap-2">
              {STAFF_LEAVE_REASONS.map((r) => (
                <Button key={r} variant="outline" className="min-h-11 whitespace-normal" disabled={send.isPending} onClick={() => send.mutate({ status: 'CANCELLED', reason: r })}>{pair(LEAVE_REASONS[r])}</Button>
              ))}
            </div>
          </section>
        ) : (
          <section>
            <h3 className="mb-2 text-sm font-semibold">{L('What happened', 'اللي حصل')}</h3>
            {log.isLoading ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : (
              <ul className="space-y-2 text-sm">
                {(log.data?.events ?? []).map((e) => (
                  <li key={e.id} className="border-b pb-2">
                    <p>{KIND[e.kind]?.() ?? e.kind}{e.detail?.source ? ` · ${pair(sourceText(e.detail.source))}` : ''}{e.detail?.reason ? ` · ${pair(leaveText(e.detail.reason))}` : ''}{e.detail?.note ? ` · ${e.detail.note}` : ''}</p>
                    <p className="text-xs text-muted-foreground">{when(e.at)}{e.by ? ` · ${e.by}` : ''}</p>
                  </li>
                ))}
                {log.data && !log.data.events.length && <li className="text-muted-foreground">{L('He joined before this log existed.', 'دخل القايمة قبل ما السجل ده يتعمل.')}</li>}
              </ul>
            )}
          </section>
        )}

        {canEdit && !showReasons && (
          <Button variant="ghost" className="min-h-11 text-red-600" onClick={() => setLeaving(true)}>{L('Out of the waiting list', 'خرّجه من القايمة')}</Button>
        )}
      </DialogContent>
    </Dialog>
  )
}
