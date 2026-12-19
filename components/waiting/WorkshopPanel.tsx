'use client'

/**
 * «ورشة للمستنيين» on a queue's page (docs/design-waiting-list.md, batch 5): one free session while they wait. The desk invites
 * the whole queue, writes the answer of a family that told us by phone, and ticks who came on the day.
 */

import { time12 } from '@/lib/groups/slot-text'
import { useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Hammer, Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { Button } from '@/components/ui/button'
import { ask } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusPill } from '@/components/ui/status-pill'
import type { QueueDetail } from '@/lib/waiting/queues'

const API = '/api/waiting-list/queues/workshop'
const field = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm'
const kids = (n: number) => L(n === 1 ? '1 child' : `${n} children`, arCount(n, AR_NOUN.child))
const dayText = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })

function useWorkshop(done?: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ method, body }: { method: 'POST' | 'PATCH'; body: Record<string, unknown>; said: string }) => fetchApi(API, { method, body: JSON.stringify(body) }),
    onSuccess: async (_r, v) => { notify.success(v.said, { id: 'workshop' }); done?.(); await qc.invalidateQueries({ queryKey: ['waiting-queues'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
}

/** The button of a queue that has no coming workshop. */
export function WorkshopButton({ q }: { q: QueueDetail }) {
  useI18n()
  const [open, setOpen] = useState(false)
  if (q.workshop && !q.workshop.past) return null
  return (
    <>
      <Button variant="outline" className="h-11 w-full sm:w-auto" onClick={() => setOpen(true)}><Hammer className="me-1 h-4 w-4" />{L('A workshop for them', 'ورشة ليهم')}</Button>
      {open && <WorkshopForm q={q} onClose={() => setOpen(false)} />}
    </>
  )
}

function WorkshopForm({ q, onClose }: { q: QueueDetail; onClose: () => void }) {
  const [v, setV] = useState({ title: '', date: '', time: '17:00', minutes: '90', maxKids: '', note: '', meetingUrl: '' })
  const [online, setOnline] = useState(false)
  const act = useWorkshop(onClose)
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value })
  const row = (label: string, input: React.ReactNode) => <label className="block space-y-1 text-sm font-medium"><span>{label}</span>{input}</label>
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{L('A free workshop for who waits', 'ورشة مجانية للمستنيين')}</DialogTitle>
          <DialogDescription>{L(`${kids(q.waiting + q.offered)} will be invited. No invoice, and their places in line stay.`, `هندعي ${kids(q.waiting + q.offered)}. من غير فاتورة، ودورهم زي ما هو.`)}</DialogDescription>
        </DialogHeader>
        <form className="space-y-3" onSubmit={(e) => {
          e.preventDefault()
          act.mutate({ method: 'POST', body: { key: q.key, title: v.title, date: v.date, time: v.time, minutes: Number(v.minutes), maxKids: v.maxKids ? Number(v.maxKids) : null, note: v.note || undefined, online, meetingUrl: online ? v.meetingUrl : null }, said: L('The families are invited', 'اتبعتت الدعوة للعائلات') })
        }}>
          {row(L('Name', 'اسم الورشة'), <input className={field} required minLength={3} maxLength={80} value={v.title} onChange={set('title')} placeholder={L('e.g. Build your first robot', 'مثلاً: ابني أول روبوت ليك')} />)}
          <div className="grid grid-cols-2 gap-3">
            {row(L('Day', 'اليوم'), <input type="date" className={field} required value={v.date} onChange={set('date')} />)}
            {row(L('Time', 'الساعة'), <input type="time" className={field} required value={v.time} onChange={set('time')} />)}
            {row(L('Minutes', 'كام دقيقة'), <input type="number" inputMode="numeric" min={30} max={300} className={field} required value={v.minutes} onChange={set('minutes')} />)}
            {row(L('Seats (empty = no limit)', 'الأماكن (فاضي = من غير حد)'), <input type="number" inputMode="numeric" min={1} max={50} className={field} value={v.maxKids} onChange={set('maxKids')} />)}
          </div>
          <label className="flex min-h-11 items-center gap-2 text-sm font-medium"><input type="checkbox" className="h-5 w-5" checked={online} onChange={(e) => setOnline(e.target.checked)} />{L('Online workshop', 'ورشة أونلاين')}</label>
          {online && row(L('Meeting link (reaches who says «coming»)', 'لينك الاجتماع (بيوصل للي يقول «جايين»)'), <input type="url" dir="ltr" className={field} required maxLength={500} value={v.meetingUrl} onChange={set('meetingUrl')} placeholder="https://meet.google.com/…" />)}
          <p className="text-xs text-slate-500">{L('It is also an event: «coming» = a ticket, the door scans it, the stamp and the family rating work as for any event.', 'هتتعمل فعالية كمان: «جايين» = تذكرة، والباب بيمسحها، والختم وتقييم العيلة زي أي فعالية.')}</p>
          {row(L('A note for the families (optional)', 'ملاحظة للعائلات (اختياري)'), <input className={field} maxLength={300} value={v.note} onChange={set('note')} />)}
          <Button type="submit" className="h-11 w-full" disabled={act.isPending}>{act.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{L('Invite them', 'ابعت الدعوة')}</Button>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/** Who comes, then who came. */
export function WorkshopPanel({ q, canEdit }: { q: QueueDetail; canEdit: boolean }) {
  useI18n()
  const act = useWorkshop()
  const w = q.workshop
  if (!w) return null
  const count = (c: boolean | null) => w.guests.filter((g) => g.coming === c).length
  const saved = L('Saved', 'اتسجلت')
  return (
    <section className="space-y-3 rounded-2xl border border-violet-200 bg-white p-4" data-testid="workshop">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <h3 className="font-semibold">{L('Workshop:', 'ورشة:')} {w.title}</h3>
          <p className="text-sm text-slate-600">{dayText(w.date)} · {time12(w.time, L('en', 'ar') === 'ar')} · {L(`${w.minutes} minutes`, arCount(w.minutes, AR_NOUN.minute))}{w.online ? ` · ${L('Online', 'أونلاين')}` : ''}</p>
          {w.eventId && <a href={`/dashboard/events?id=${w.eventId}`} className="text-xs font-semibold text-indigo-700 underline">{L('Open its event (tickets, run sheet, close)', 'افتح الفعالية بتاعتها (التذاكر، جدول اليوم، القفل)')}</a>}
        </div>
        <StatusPill tone={count(true) ? 'good' : 'wait'}>{w.maxKids ? L(`${count(true)} of ${w.maxKids} coming`, `${count(true)} من ${w.maxKids} جايين`) : L(`${count(true)} coming`, `${count(true)} جايين`)}</StatusPill>
      </div>
      <ul className="divide-y rounded-xl border">
        {w.guests.map((g) => (
          <li key={g.studentId} className="flex items-center justify-between gap-2 px-3 py-2 text-sm">
            <span className="min-w-0 truncate font-medium">{g.name}</span>
            {!canEdit ? <span className="text-slate-600">{g.coming === null ? L('no answer', 'ماردش') : g.coming ? L('coming', 'جاي') : L('not coming', 'مش جاي')}</span> : w.started ? (
              <label className="flex min-h-11 shrink-0 items-center gap-2"><input type="checkbox" className="h-5 w-5 accent-emerald-700" checked={!!g.came} disabled={act.isPending} onChange={(e) => act.mutate({ method: 'PATCH', body: { id: w.id, studentId: g.studentId, came: e.target.checked }, said: saved })} />{L('Came', 'حضر')}</label>
            ) : (
              <span className="flex shrink-0 gap-1">
                {([[true, L('Coming', 'جاي')], [false, L('No', 'لأ')]] as const).map(([coming, text]) => (
                  <Button key={text} type="button" size="sm" className="h-10" aria-pressed={g.coming === coming} variant={g.coming === coming ? 'default' : 'outline'} disabled={act.isPending || g.coming === coming} onClick={() => act.mutate({ method: 'PATCH', body: { id: w.id, studentId: g.studentId, coming }, said: saved })}>{text}</Button>
                ))}
              </span>
            )}
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
        <span>{w.started ? L(`${w.guests.filter((g) => g.came).length} came`, `حضر ${w.guests.filter((g) => g.came).length}`) : L(`${count(null)} did not answer yet`, `${count(null)} لسه ماردوش`)}</span>
        {canEdit && !w.past && <Button variant="ghost" size="sm" className="h-10" disabled={act.isPending} onClick={async () => { if (await ask(L('Cancel the workshop and tell the families?', 'نلغي الورشة ونبلّغ العائلات؟'), { danger: true })) act.mutate({ method: 'PATCH', body: { id: w.id, cancel: true }, said: L('Cancelled, the families are told', 'اتلغت والعائلات اتبلّغت') }) }}>{L('Cancel the workshop', 'الغي الورشة')}</Button>}
      </div>
    </section>
  )
}
