'use client'

/**
 * «الطوابير» (docs/design-waiting-list.md §2): a card per queue, the ones that need work first. A card opens its page:
 * what it needs, the groups that have room, then the children in turn.
 */

import { useState } from 'react'
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Plus, UserPlus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { Button } from '@/components/ui/button'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { StatusPill, TONES, type Tone } from '@/components/ui/status-pill'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { campusLabel } from '@/lib/places/label'
import { MAX_MISSED } from '@/lib/waiting/rules'
import type { QueueState } from '@/lib/waiting/queues-rules'
import type { QueueCard, QueueDetail } from '@/lib/waiting/queues'
import { ageText, daysText, type Ref } from './ChildrenList'
import { OfferSeatsDialog, OpenGroupDialog } from './OpenGroup'
import { ChildAnswer, ReadyPanel } from './ReadyPanel'
import { WorkshopButton, WorkshopPanel } from './WorkshopPanel'

type Child = QueueDetail['children'][number]
const STATE: Record<QueueState, { label: () => string; tone: Tone }> = {
  READY: { label: () => L('Enough for a group', 'العدد كفّى'), tone: 'good' },
  SEATS: { label: () => L('There is room now', 'فيه مكان فاضي'), tone: 'new' },
  LEVEL: { label: () => L('Level not decided', 'المستوى لسه ماتحددش'), tone: 'wait' },
  FILLING: { label: () => L('Still filling', 'لسه بيكمل'), tone: 'neutral' },
}
const children = (n: number) => L(n === 1 ? '1 child' : `${n} children`, arCount(n, AR_NOUN.child))
const places = (n: number) => L(n === 1 ? '1 seat' : `${n} seats`, arCount(n, AR_NOUN.place))
const title = (q: QueueCard) => `${q.course.name}${q.level ? ` — ${q.level.name}` : ''}`
const slotText = (slots: unknown) => (Array.isArray(slots) ? (slots as { dayOfWeek: number; time: string }[]).map((s) => `${dayName(s.dayOfWeek)} ${s.time}`).join(' · ') : '')
const BAND: Record<string, () => string> = { MORNING: () => L('morning', 'الصبح'), AFTERNOON: () => L('afternoon', 'العصر'), EVENING: () => L('evening', 'المغرب') }

/** one sentence under the number: what is missing or what is free */
/** Everybody already has an offer: nothing to do here until the families answer. */
const allOffered = (q: QueueCard) => q.waiting === 0 && q.offered > 0

function hint(q: QueueCard) {
  if (allOffered(q)) return L('Waiting for the families to answer', 'مستنيين رد العائلات')
  if (q.state === 'READY') return L(`A group needs ${q.needed}`, `الجروب محتاج ${q.needed}`)
  if (q.state === 'SEATS') return q.free === null ? L('An open group has no limit', 'فيه جروب مفتوح من غير حد أقصى') : L(`${places(q.free)} free in open groups`, `فيه ${places(q.free)} في جروبات مفتوحة`)
  if (q.state === 'LEVEL') return L('Decide the level to join a queue', 'حدّد المستوى علشان يدخلوا طابور')
  return L(`${Math.max(0, q.needed - q.waiting)} more to open a group`, `ناقص ${Math.max(0, q.needed - q.waiting)} علشان نفتح جروب`)
}

function Meter({ q }: { q: QueueCard }) {
  if (q.state === 'LEVEL') return null
  return (
    <div className="h-2 overflow-hidden rounded-full bg-slate-100" role="img" aria-label={`${q.waiting} / ${q.needed}`}>
      <div className={`h-full rounded-full ${q.waiting >= q.needed ? 'bg-emerald-600' : 'bg-amber-500'}`} style={{ width: `${Math.min(100, (q.waiting / q.needed) * 100)}%` }} />
    </div>
  )
}

export function Queues({ selected, onSelect, campuses, campusId, onCampus, canOpenGroup, canAsk, onChild, onAdd }: {
  selected: string | null; onSelect: (key: string | null) => void; campuses: Ref[]; campusId: string; onCampus: (id: string) => void; canOpenGroup: boolean; canAsk: boolean
  onChild: (c: Child, q: QueueDetail) => void; onAdd?: (c: Child, q: QueueDetail) => void
}) {
  const { dir } = useI18n()
  const list = useQuery({ queryKey: ['waiting-queues', 'all', campusId], queryFn: () => fetchApi<QueueCard[]>(`/api/waiting-list/queues${campusId ? `?campusId=${campusId}` : ''}`) })
  const one = useQuery({ queryKey: ['waiting-queues', selected], queryFn: () => fetchApi<QueueDetail>(`/api/waiting-list/queues?key=${selected}`), enabled: !!selected, retry: false })
  const [opening, setOpening] = useState(false)
  const [offering, setOffering] = useState<QueueDetail['groups'][number] | null>(null)
  const Back = dir === 'rtl' ? ArrowRight : ArrowLeft
  const Go = dir === 'rtl' ? ChevronLeft : ChevronRight

  if (selected) {
    const q = one.data
    return (
      <div className="space-y-4" data-testid="queue-page">
        <Button variant="ghost" onClick={() => onSelect(null)}><Back className="me-1 h-4 w-4" />{L('All queues', 'كل الطوابير')}</Button>
        {one.isLoading ? <PageSkeleton variant="list" rows={5} title={false} /> : !q ? (
          <p className="rounded-xl border bg-white p-4 text-sm text-slate-600">{L('This queue is empty now, or it is not in your places.', 'الطابور ده فضي، أو مش في أماكنك.')}</p>
        ) : (
          <>
            <header className={`space-y-3 rounded-2xl border p-4 ${TONES[STATE[q.state].tone].box}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div><h2 className="text-lg font-semibold">{title(q)}</h2><p className="text-sm text-slate-600">{q.campus.name}</p></div>
                <StatusPill tone={STATE[q.state].tone}>{STATE[q.state].label()}</StatusPill>
              </div>
              <p className="text-sm"><strong>{children(q.waiting)}</strong> {L('waiting', q.waiting === 1 ? 'مستني' : 'مستنيين')} · {hint(q)}{q.offered > 0 && ` · ${L(`${q.offered} have an offer`, `${children(q.offered)} ${q.offered === 1 ? 'معروض عليه' : 'معروض عليهم'} مكان`)}`}</p>
              <Meter q={q} />
              {canOpenGroup && canAsk && q.level && !allOffered(q) && (
                <Button className="h-11 w-full sm:w-auto" variant={q.state === 'READY' || (q.poll?.confirmed ?? 0) >= q.needed ? 'default' : 'outline'} onClick={() => setOpening(true)}><Plus className="me-1 h-4 w-4" />{L('Open a group', 'افتح جروب')}</Button>
              )}
            </header>
            {q.join && !q.poll && (
              <p className="rounded-2xl border border-sky-200 bg-sky-50 p-3 text-sm text-sky-900" data-testid="join-hint">{L(`${children(q.join.waiting)} wait for the same level in ${q.join.campus.name}: together you have enough for a group. Ask them if they would come here.`, `في ${q.join.campus.name} ${children(q.join.waiting)} مستنيين نفس المستوى: مع بعض تكفّوا جروب. اسألهم ييجوا هنا.`)}</p>
            )}
            {opening && <OpenGroupDialog q={q} onClose={() => setOpening(false)} />}
            {offering && <OfferSeatsDialog q={q} group={offering} onClose={() => setOffering(null)} />}
            {q.closed && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900" data-testid="queue-closed">{L('This course is not offered in this branch any more. Who waits keeps his place; nobody new can ask for it here.', 'الكورس ده مابقاش متاح في الفرع ده. اللي مستني دوره محفوظ، ومحدش جديد يقدر يطلبه هنا.')}</p>}
            {q.soon && <p className="rounded-2xl border border-slate-200 bg-white p-3 text-sm text-slate-700" data-testid="queue-soon">{L(`${children(q.soon.count)} more finish ${q.soon.from} within a month and will want this level.`, `${children(q.soon.count)} كمان بيخلّصوا ${q.soon.from} خلال شهر وهيحتاجوا المستوى ده.`)}</p>}
            {canAsk && q.level && (
              <div className="flex flex-wrap gap-2 [&>section]:w-full">
                {!allOffered(q) && <ReadyPanel q={q} />}
                <WorkshopButton q={q} />
              </div>
            )}
            <WorkshopPanel q={q} canEdit={canAsk} />

            {q.groups.length > 0 && (
              <section className="space-y-2">
                <h3 className="font-semibold">{L('Groups with room', 'جروبات ليها مكان')}</h3>
                <div className="divide-y rounded-xl border bg-white">
                  {q.groups.map((g) => (
                    <div key={g.id} className="flex items-center justify-between gap-2 p-3">
                      <Link href={`/dashboard/groups?group=${g.id}`} className="min-w-0 hover:underline">
                        <span className="block truncate font-medium">{g.label}</span>
                        <span className="text-xs text-slate-500">{slotText(g.scheduleSlots) || L('no times yet', 'لسه من غير مواعيد')} · {g.free === null ? L('no limit', 'من غير حد') : places(g.free)}</span>
                      </Link>
                      {canAsk && q.waiting > 0 && <Button size="sm" className="h-11 shrink-0" variant={q.state === 'SEATS' ? 'default' : 'outline'} onClick={() => setOffering(g)}>{L('Offer the seat', 'اعرض المكان')}</Button>}
                    </div>
                  ))}
                </div>
              </section>
            )}

            <section className="space-y-2">
              <h3 className="font-semibold">{L('In line', 'بالدور')}</h3>
              <ol className="divide-y rounded-xl border bg-white">
                {q.children.map((c) => (
                  <li key={c.studentId} className="flex gap-3 p-3">
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-100 text-sm font-semibold">{c.turn}</span>
                    <div className="min-w-0 flex-1 space-y-1.5">
                      <button type="button" className="block min-h-8 max-w-full truncate text-start font-medium hover:underline" onClick={() => onChild(c, q)}>{c.name}</button>
                      <p className="text-xs text-slate-500">{L('waiting', 'في القايمة من')} {daysText(c.daysWaiting)}{ageText(c.age)}{c.phone && <> · <a href={`tel:${c.phone}`} className="underline" dir="ltr">{c.phone}</a></>}</p>
                      <div className="flex flex-wrap gap-1.5">
                        {c.offerUntil && <StatusPill tone="good">{c.group ? L(`A seat is kept in ${c.group.label}`, `مكان محجوز في ${c.group.label}`) : L('A seat is kept for him', 'فيه مكان محجوز له')}</StatusPill>}
                        {c.busy && <StatusPill tone="new">{L('Has an offer in another group, or is in one', 'معاه عرض في جروب تاني، أو جوّه جروب')}</StatusPill>}
                        {c.from && <StatusPill tone="new">{L(`From ${c.from}, agreed to come`, `من ${c.from} ووافق ييجي`)}</StatusPill>}
                        {c.first && <StatusPill tone="new">{L('First in line', 'أول الدور')}</StatusPill>}
                        {c.callDue && <StatusPill tone={c.missedOffers >= MAX_MISSED ? 'bad' : 'wait'}>{L('Call the family', 'كلّم العيلة')}</StatusPill>}
                        {c.ageOut && <StatusPill tone="wait">{c.ageOut === 'NOW' ? L('Older than this course', 'أكبر من سن الكورس') : L('Soon too old for this course', 'قرّب يعدّي سن الكورس')}{q.nextTrack && ` · ${L(`suits ${q.nextTrack}`, `يناسبه ${q.nextTrack}`)}`}</StatusPill>}
                        {c.late && <StatusPill tone="bad">{L('Has late invoices', 'عليه متأخرات')}</StatusPill>}
                        {c.excluded && <StatusPill tone="bad">{L('Left before without paying', 'خرج قبل كده علشان الدفع')}</StatusPill>}
                        {c.sibling && <StatusPill tone="neutral">{L(`With ${c.sibling} (same family)`, `مع ${c.sibling} (نفس العيلة)`)}</StatusPill>}
                        {c.group && !c.offerUntil && <StatusPill tone="neutral">{L('Wants', 'عايز')} {c.group.label}</StatusPill>}
                      </div>
                      <p className="text-xs text-slate-500">
                        {c.times ? `${c.times.days.map(dayName).join(L(', ', '، '))} · ${BAND[c.times.band]?.() ?? ''}` : L('Times not known', 'مواعيده مش معروفة')}
                        {' · '}{c.lastContact ? `${L('last contact', 'آخر تواصل')} ${new Date(c.lastContact.at).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short' })}` : L('never called', 'ماحدش كلّمه')}
                      </p>
                      {canAsk && <ChildAnswer q={q} studentId={c.studentId} />}
                    </div>
                    {onAdd && <Button size="sm" variant="outline" className="h-10 shrink-0" aria-label={L(`Add ${c.name} to a group`, `ضيف ${c.name} لجروب`)} onClick={() => onAdd(c, q)}><UserPlus className="h-4 w-4" /></Button>}
                  </li>
                ))}
              </ol>
            </section>
          </>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3" data-testid="queues">
      {campuses.length > 1 && (
        <select aria-label={L('Branch', 'الفرع')} value={campusId} onChange={(e) => onCampus(e.target.value)} className="h-11 w-full rounded-lg border border-slate-200 bg-white px-3 text-sm sm:w-72">
          <option value="">{L('All my places', 'كل أماكني')}</option>
          {campuses.map((c) => <option key={c.id} value={c.id}>{campusLabel(c)}</option>)}
        </select>
      )}
      {list.isLoading ? <PageSkeleton variant="list" rows={4} title={false} /> : list.isError ? <p className="text-sm text-red-600">{(list.error as Error).message}</p> : !list.data?.length ? (
        <p className="rounded-xl border bg-white p-6 text-center text-sm text-slate-600">{L('Nobody is waiting. New children appear here by themselves.', 'مفيش حد مستني. أي طفل جديد هيظهر هنا لوحده.')}</p>
      ) : (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.map((q) => (
            <button key={q.key} type="button" onClick={() => { onSelect(q.key); window.scrollTo({ top: 0 }) }} data-state={q.state} className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 text-start transition hover:border-sky-600">
              <div className="flex items-start justify-between gap-2">
                {/* S1039 (test 15/12): the course name stays on one line next to the badge on a tablet (full name on hover) */}
                <div className="min-w-0"><p className="truncate font-semibold" title={title(q)}>{title(q)}</p><p className="text-xs text-slate-500">{q.campus.name}</p></div>
                <span className="shrink-0"><StatusPill tone={STATE[q.state].tone}>{STATE[q.state].label()}</StatusPill></span>
              </div>
              <div>
                <p className="text-2xl font-bold">{q.waiting}{q.level && <span className="text-base font-normal text-slate-500"> / {q.needed}</span>}</p>
                {q.closed && <p className="text-xs text-amber-800">{L('Not offered in this branch any more', 'مابقاش متاح في الفرع ده')}</p>}
                {q.join && <p className="text-xs text-sky-700">{L(`With ${q.join.campus.name} (${q.join.waiting}) there is enough for a group`, `مع ${q.join.campus.name} (${q.join.waiting}) تكفّوا جروب`)}</p>}
                <p className="text-xs text-slate-600">{hint(q)}{q.confirmed !== null && <strong className="text-emerald-700"> · {L(`${q.confirmed} confirmed the time`, `${q.confirmed} أكدوا الميعاد`)}</strong>}</p>
              </div>
              <Meter q={q} />
              <p className="flex items-center justify-between text-xs text-slate-500">
                <span>
                  {L('longest wait', 'أطول انتظار')} {daysText(q.longest)}{q.offered > 0 && ` · ${L(`${q.offered} offered`, `${q.offered} ${q.offered === 1 ? 'معروض عليه' : 'معروض عليهم'}`)}`}
                  {q.toCall > 0 && <span className="text-rose-700"> · {L(`${q.toCall} to call`, `${q.toCall} محتاجين مكالمة`)}</span>}
                </span>
                <Go className="h-4 w-4" />
              </p>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
