'use client'

/**
 * Two steps of the desk on a queue (docs/design-waiting-list.md, batch 2 piece 3):
 * OpenGroupDialog  — a new group: the time (with a free room) → the instructor → the names → open and send the offers
 * OfferSeatsDialog — an open group that has room: the names → send the offers
 * The families answer from their home page; nobody is put in a group without a yes.
 */

import { QualifyLink } from './QualifyLink'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { egp } from '@/lib/i18n/money'
import { compactSlots } from '@/lib/groups/slot-text'
import { cleanSlots } from '@/lib/groups/schedule-calendar'
import type { OpenPlan } from '@/lib/waiting/open'
import type { QueueDetail } from '@/lib/waiting/queues'
import type { TimeSlot } from '@/lib/waiting/times-rules'
import { InviteList, useInvite } from './InviteList'
import { TimePicker } from './TimePicker'

const OPEN = '/api/waiting-list/queues/open'
const OFFER = '/api/waiting-list/queues/offer'
const dayMonth = (d: string) => new Date(`${d}T12:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', day: 'numeric', month: 'long' })
const field = 'h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm'
type Result = { groupId: string; offered: number; left: number; teacherProblem?: string | null }

function useSend(onClose: () => void) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: ({ path, body }: { path: 'open' | 'offer'; body: unknown }) => fetchApi<Result>(path === 'open' ? OPEN : OFFER, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: async (r, v) => {
      const sent = r.offered ? L(`the offer went to ${r.offered}`, `العرض وصل لـ ${arCount(r.offered, AR_NOUN.family)}`) : L('no offer was sent', 'مفيش عروض اتبعتت')
      notify.success(v.path === 'open' ? L(`The group is open and ${sent}`, `الجروب اتفتح، و${sent}`) : L(`Done: ${sent}`, `تمام: ${sent}`), { id: `waiting-${v.path}` })
      if (r.teacherProblem) notify.error(r.teacherProblem)
      if (r.left > 0) notify.error(L(`${r.left} got no offer: already in a group of this level, has another offer, or the seats ran out`, `${arCount(r.left, AR_NOUN.child)} ماوصلهمش عرض: في جروب لنفس المستوى، أو معاهم عرض تاني، أو الأماكن خلصت`), { id: 'waiting-left' })
      onClose()
      await Promise.all([qc.invalidateQueries({ queryKey: ['waiting-queues'] }), qc.invalidateQueries({ queryKey: ['groups'] })])
    },
    onError: (e: Error) => notify.error(e.message),
  })
}

export function OpenGroupDialog({ q, onClose }: { q: QueueDetail; onClose: () => void }) {
  const { dir } = useI18n()
  const [own, setOwn] = useState<TimeSlot[] | null>(null)
  const [pick, setPick] = useState(0)
  const [otherOpen, setOtherOpen] = useState(false)
  const plan = useQuery({ queryKey: ['waiting-open', q.key, own], queryFn: () => fetchApi<OpenPlan>(`${OPEN}?key=${q.key}${own ? `&slots=${encodeURIComponent(JSON.stringify(own))}` : ''}`), staleTime: 0, retry: false })
  const p = plan.data
  // the first time that can really be used is chosen
  const chosen = p ? p.options[pick]?.block ? p.options.find((o) => !o.block) : p.options[pick] : undefined
  const text = (s: TimeSlot[]) => compactSlots(s, dayName, dir === 'rtl')
  const hasConfirmed = !!p?.options.some((o) => (o.confirmed ?? 0) > 0)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{L('Open a group', 'افتح جروب')}</DialogTitle>
          <DialogDescription>{q.course.name} — {q.level?.name} · {q.campus.name}</DialogDescription>
        </DialogHeader>
        {plan.isError ? <p className="text-sm text-rose-700">{(plan.error as Error).message}</p> : !p ? <p className="flex items-center gap-2 text-sm text-slate-600"><Loader2 className="h-4 w-4 animate-spin" />{L('Looking for a room and an instructor…', 'بندوّر على قاعة ومدرب…')}</p> : (
          <div className="space-y-4">
            <section className="space-y-2">
              <h3 className="text-sm font-semibold">{L('The time', 'الميعاد')}</h3>
              {p.options.map((o, i) => (
                <label key={i} className={`flex items-start gap-3 rounded-xl border p-3 text-sm ${o.block ? 'border-slate-200 opacity-60' : o === chosen ? 'cursor-pointer border-sky-600 bg-sky-50' : 'cursor-pointer border-slate-200'}`}>
                  <input type="radio" name="slot" className="mt-0.5 h-5 w-5 accent-sky-700" disabled={!!o.block} checked={o === chosen} onChange={() => setPick(i)} />
                  <span className="min-w-0">
                    <span className="block font-medium">{text(o.slots)}</span>
                    <span className="block text-xs text-slate-600">
                      {[
                        o.confirmed !== null ? L(`${o.confirmed} confirmed`, `${o.confirmed} أكدوا`) : o.fits ? L(`suits ${o.fits}`, `يناسب ${o.fits}`) : '',
                        o.block ? `${L('the room is busy', 'القاعة مشغولة')}${o.block.with ? ` (${o.block.with})` : ''}` : [...new Set(o.slots.map((s) => p.rooms[s.roomId ?? '']).filter(Boolean))].join(L(', ', '، ')),
                        o.teachers.length ? '' : L('an instructor is needed', 'محتاج مدرب'),
                      ].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                </label>
              ))}
              {!p.options.length && <p className="text-sm text-rose-700">{L('No free room at any of the usual times.', 'مفيش قاعة فاضية في المواعيد المعتادة.')}</p>}
              {own ? <Button variant="ghost" size="sm" className="h-10" onClick={() => { setOwn(null); setPick(0) }}>{L('Back to the suggested times', 'ارجع للمواعيد المقترحة')}</Button>
                // S998 (owner 15/12): with confirmed times the «another time» picker stays closed (a shorter screen on the phone)
                : hasConfirmed && !otherOpen
                  ? <Button variant="outline" size="sm" className="h-10" data-testid="open-other-time" onClick={() => setOtherOpen(true)}>{L('+ Another time', '+ ميعاد تاني')}</Button>
                  : <TimePicker label={L('Another time', 'ميعاد تاني')} done={L('Check it', 'شوفه')} onDone={(s) => { setOwn(s); setPick(0) }} />}
              {p.period && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-900">{L(`«${p.period.name}» (${dayMonth(p.period.fromDate)} – ${dayMonth(p.period.toDate)}) has its own times: set this group's times there too after opening it.`, `«${p.period.name}» (${dayMonth(p.period.fromDate)} – ${dayMonth(p.period.toDate)}) ليها مواعيد خاصة: حط مواعيد الجروب فيها كمان بعد ما تفتحه.`)}</p>}
            </section>
            {chosen && <OpenForm key={text(chosen.slots)} q={q} p={p} option={chosen} onClose={onClose} />}
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}

function OpenForm({ q, p, option, onClose }: { q: QueueDetail; p: OpenPlan; option: OpenPlan['options'][number]; onClose: () => void }) {
  useI18n()
  const [name, setName] = useState(p.className)
  const [section, setSection] = useState(p.sectionName)
  const [max, setMax] = useState(p.max)
  const [teacherId, setTeacherId] = useState(option.teachers[0]?.id ?? '')
  const v = useInvite(q, option.slots, option.id, max)
  const send = useSend(onClose)
  return (
    <>
      <section className="grid grid-cols-2 gap-3 text-sm">
        <label className="col-span-2 space-y-1"><span>{L('Instructor', 'المدرب')}</span>
          <select className={field} value={teacherId} onChange={(e) => setTeacherId(e.target.value)}>
            <option value="">{L('Choose later', 'هنحدده بعدين')}</option>
            {option.teachers.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
          {!option.teachers.length && <span className="text-xs text-amber-700">{p.qualified ? L('Every qualified instructor is busy at this time', 'كل المدربين المؤهلين مشغولين في الميعاد ده') : L('No instructor of this place is qualified for this level yet', 'لسه مفيش مدرب في المكان ده مؤهل للمستوى ده')}{!p.qualified && <QualifyLink />}</span>}
        </label>
        <label className="col-span-2 space-y-1 sm:col-span-1"><span>{L('Group name', 'اسم الجروب')}</span><input className={field} maxLength={50} value={name} onChange={(e) => setName(e.target.value)} /></label>
        <div className="col-span-2 grid grid-cols-2 gap-3 sm:col-span-1">
          <label className="space-y-1"><span>{L('Letter', 'الحرف')}</span><input className={field} maxLength={10} value={section} onChange={(e) => setSection(e.target.value)} /></label>
          <label className="space-y-1"><span>{L('Seats', 'الأماكن')}</span><input type="number" inputMode="numeric" min={1} max={100} className={field} value={max || ''} onChange={(e) => setMax(Number(e.target.value))} /></label>
        </div>
      </section>
      <InviteList v={v} seats={max} />
      {p.price !== null && v.invite.length > 0 && <p className="text-xs text-slate-600">{L('If all of them join:', 'لو كلهم دخلوا:')} {egp(v.invite.length * p.price)}</p>}
      <div className="sticky -bottom-4 -mb-4 space-y-1 bg-white pb-4 pt-2">
        <Button className="h-11 w-full" disabled={send.isPending || !v.ready || !name.trim() || !section.trim() || !(max >= 1)}
          onClick={() => send.mutate({ path: 'open', body: { key: q.key, slots: option.slots, className: name, sectionName: section, maxStudents: max, teacherId: teacherId || null, ...v.body } })}>
          {send.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}
          {v.invite.length ? L(`Open and offer to ${v.invite.length}`, `افتح واعرض على ${arCount(v.invite.length, AR_NOUN.child)}`) : L('Open without offers', 'افتح من غير عروض')}
        </Button>
        <p className="text-center text-xs text-slate-500">{L('A child joins only after his family says yes', 'الطفل بيدخل بعد ما عيلته توافق')}</p>
      </div>
    </>
  )
}

export function OfferSeatsDialog({ q, group, onClose }: { q: QueueDetail; group: QueueDetail['groups'][number]; onClose: () => void }) {
  const { dir } = useI18n()
  const [slots] = useState(() => cleanSlots(group.scheduleSlots))
  const v = useInvite(q, slots, null, group.free)
  const send = useSend(onClose)
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{L(`A seat in ${group.label}`, `مكان في ${group.label}`)}</DialogTitle>
          <DialogDescription>{compactSlots(slots, dayName, dir === 'rtl') || L('no times yet', 'لسه من غير مواعيد')}</DialogDescription>
        </DialogHeader>
        <InviteList v={v} seats={group.free} />
        <Button className="h-11 w-full" disabled={send.isPending || !v.ready || !v.invite.length} onClick={() => send.mutate({ path: 'offer', body: { key: q.key, groupId: group.id, ...v.body } })}>
          {send.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{L(`Offer to ${v.invite.length}`, `اعرض على ${arCount(v.invite.length, AR_NOUN.child)}`)}
        </Button>
        <p className="text-center text-xs text-slate-500">{L('The seat is kept until the family answers', 'المكان بيفضل محجوز لحد ما العيلة ترد')}</p>
      </DialogContent>
    </Dialog>
  )
}
