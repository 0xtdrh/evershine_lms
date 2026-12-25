'use client'

/**
 * «Continue in a group» after a camp (owner 21/12) — the family's card: the groups that suit each child (own branch first,
 * then online), the offer and its last day, book with one press (brothers → the same group), «no time suits» → the waiting
 * list, «no, thank you» with a reason, a free trial session when that is the offer, and the test first when the camp asks it.
 */
import { firstMeetingDay } from '@/lib/groups/first-meeting'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CheckCircle2, GraduationCap, Loader2, Rocket } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { ask } from '@/components/ui/confirm-dialog'
import { dayText, money } from './labels'

interface Group { id: string; name: string; campusId: string; campusName: string; online: boolean; own: boolean; slots: { dayOfWeek: number; time: string }[]; startDate: string | null; free: number | null; price: number | null }
interface Child {
  id: string; name: string; status: string; until: string | null; live: boolean; code: string | null; photo: string | null; certificate: string | null
  coachNote: string | null; coachLevel: string | null; trialAsked: boolean; booked: { status: string; group: string | null } | null
  choices: { fit: string; level: { id: string; name: string } | null; groups: Group[]; test: { done: boolean; link: string } | null; slug: string | null; person: boolean } | null
}
export interface GoCard { eventId: string; title: string; body: string; offer: { kind: string; text: string }; reasons: { key: string; ar: string; en: string }[]; children: Child[] }

export const useGo = () => useQuery({ queryKey: ['family-go'], queryFn: () => fetchApi<GoCard[]>('/api/guardian-portal/events/go') })

const when = (g: Group) => g.slots.map((s) => `${dayName(s.dayOfWeek)} ${s.time}`).join(' · ')

/** What really happened to the booking: many places confirm it first, and a child without a group is only in the queue. */
function bookedText(b: Child['booked']) {
  if (!b) return L('In a group now 👏', 'بقى في جروب 👏')
  if (!b.group && (b.status === 'REVIEW' || b.status === 'PLACEMENT')) return L('Your request arrived: the branch confirms it, then the waiting list', 'طلبكم وصل: الفرع بيأكّده وبعدها قايمة الانتظار')
  if (!b.group) return L('On the waiting list: we tell you when a time opens', 'في قايمة الانتظار: هنبلّغكم أول ما ميعاد يفتح')
  if (b.status === 'REVIEW' || b.status === 'PLACEMENT') return L(`Your request arrived (${b.group}): the branch confirms it`, `طلبكم وصل (${b.group}): مستني تأكيد الفرع`)
  if (b.status === 'WAITING') return L(`On the waiting list of ${b.group}`, `في قايمة انتظار ${b.group}`)
  if (b.status === 'HOLD') return L(`Booked: ${b.group} · pay the invoice to keep the seat`, `اتحجز: ${b.group} · ادفعوا الفاتورة علشان المكان يفضل`)
  return L(`Booked: ${b.group}`, `اتحجز: ${b.group}`)
}

export function GoCards() {
  useI18n()
  const qc = useQueryClient()
  const { data } = useGo()
  const [no, setNo] = useState<{ ids: string[]; reasons: GoCard['reasons'] } | null>(null)
  const done = () => { qc.invalidateQueries({ queryKey: ['family-go'] }); qc.invalidateQueries({ queryKey: ['family-events'] }) }
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi<unknown>('/api/guardian-portal/events/go', { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (r, b) => {
      done()
      notify.success(b.action === 'CALL' ? L('We will call you soon', 'هنكلّمكم قريب') : b.action === 'BOOK' ? (b.groupId ? (Array.isArray(r) && r.some((x: { status?: string }) => x.status === 'HOLD') ? L('Booked: the invoice is in «My invoices». Pay it to keep the seat.', 'اتحجز: الفاتورة في «فواتيري». ادفعوها علشان المكان يفضل ليكم.') : L('We got your request: the branch confirms it and tells you.', 'وصلنا طلبكم: الفرع هيأكّده ويبلّغكم.')) : Array.isArray(r) && r.some((x: { status?: string }) => x.status === 'WAITING') ? L('On the waiting list: we will tell you when a time opens.', 'اتسجّلتوا في قايمة الانتظار: هنبلّغكم أول ما ميعاد يفتح.') : L('We got your request: the branch confirms it, then the waiting list.', 'وصلنا طلبكم: الفرع هيأكّده وبعدها قايمة الانتظار.')) : b.action === 'TRIAL' ? L('We will call you to book the trial session', 'هنكلّمكم نحجز الحصة التجريبية') : L('Thank you, we got it', 'شكرًا، وصلنا ردكم'))
    },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data?.length) return null

  return (
    <div className="space-y-3">
      {data.map((card) => {
        const open = card.children.filter((c) => c.status === 'OFFERED')
        // brothers: the groups every open child may take, with a seat for each → one press books them together
        const shared = open.length > 1 ? (open[0].choices?.groups ?? []).filter((g) => (g.free == null || g.free >= open.length) && open.every((c) => c.choices?.groups.some((x) => x.id === g.id))) : []
        return (
          <section key={card.eventId} className="space-y-3 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
            <div className="flex items-start gap-2">
              <Rocket className="mt-0.5 h-5 w-5 shrink-0 text-emerald-700" />
              <div className="min-w-0">
                <h2 className="font-bold text-emerald-900">{card.title}</h2>
                <p className="text-sm text-emerald-900">{card.body}</p>
              </div>
            </div>
            {shared.length > 0 && (
              <div className="rounded-xl bg-white p-3">
                <p className="text-sm font-semibold text-slate-800">{L('Book them together in one group', 'احجزوهم مع بعض في جروب واحد')}</p>
                <div className="mt-2 space-y-2">
                  {shared.map((g) => <GroupRow key={g.id} g={g} busy={act.isPending} onBook={() => act.mutate({ action: 'BOOK', ids: open.map((c) => c.id), groupId: g.id })} label={open.length === 2 ? L('Book for both', 'احجز للاتنين') : L('Book for all', 'احجز لهم كلهم')} />)}
                </div>
              </div>
            )}
            {card.children.map((c) => (
              <div key={c.id} className="space-y-2 rounded-xl bg-white p-3">
                <div className="flex items-center gap-3">
                  {c.photo && <img src={c.photo} alt="" className="h-12 w-12 rounded-lg object-cover" />}
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-slate-900">{c.name}</p>
                    {c.coachLevel && <p className="text-xs text-indigo-700"><GraduationCap className="me-1 inline h-3.5 w-3.5" />{L('The coach suggests', 'المدرّب بيقترح')}: {c.coachLevel}</p>}
                    {c.certificate && <a href={c.certificate} className="text-xs text-indigo-700 underline">{L('The certificate', 'الشهادة')}</a>}
                  </div>
                </div>
                {c.coachNote && <p className="rounded-lg bg-indigo-50 p-2 text-sm text-indigo-900">💬 {c.coachNote}</p>}
                {c.status !== 'OFFERED' ? (
                  <p className="flex items-center gap-1 text-sm font-semibold text-emerald-800"><CheckCircle2 className="h-4 w-4 shrink-0" /> {bookedText(c.booked)}
                    {c.booked?.status === 'HOLD' && <a href="/dashboard/fees" className="ms-auto flex min-h-10 shrink-0 items-center rounded-lg bg-indigo-600 px-3 text-xs text-white">{L('Pay now', 'ادفع دلوقتي')}</a>}</p>
                ) : (
                  <>
                    {c.live && c.code && <p className="text-xs text-emerald-800">🎁 {card.offer.text} <span dir="ltr" className="font-mono">{c.code}</span></p>}
                    {!c.live && c.until && <p className="text-xs text-slate-500">{L('The discount ended; you can still book.', 'الخصم خلص، لكن لسه تقدروا تحجزوا.')}</p>}
                    {c.choices?.test && !c.choices.test.done && (
                      <a href={c.choices.test.link} className="flex min-h-11 items-center justify-center rounded-xl border border-indigo-300 bg-indigo-50 px-3 text-sm font-semibold text-indigo-800">🧩 {L('Take the 5-minute test: it tells the right level', 'اعملوا اختبار 5 دقايق: بيقولكم المستوى المناسب')}</a>
                    )}
                    {c.choices?.fit === 'NO_PERSON' && <a href={`/register${c.choices.slug ? `?course=${encodeURIComponent(c.choices.slug)}` : ''}`} className="flex min-h-11 items-center justify-center rounded-xl bg-indigo-600 px-3 text-sm font-semibold text-white">{L('Add the child and book', 'ضيفوا الطفل واحجزوا')}</a>}
                    {c.choices?.fit === 'ENROLLED' && <p className="text-sm text-slate-600">{L('Already learning this course 👏', 'بيتعلّم الكورس ده بالفعل 👏')}</p>}
                    {(c.choices?.fit === 'NOT_SUITABLE' || (c.choices?.fit === 'NO_COURSE' && (!c.choices.test || c.choices.test.done))) && (
                      <div className="space-y-2 rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
                        <p>{c.choices.fit === 'NOT_SUITABLE' ? L('This course does not suit the age.', 'الكورس ده مش مناسب للسن.') : L('The course that suits is not open for booking here yet.', 'الكورس المناسب لسه مش مفتوح للحجز من هنا.')} {L('We help you choose.', 'هنساعدكم تختاروا.')}</p>
                        {c.trialAsked ? <p className="text-emerald-800">✅ {L('We will call you', 'هنكلّمكم')}</p> : <Button size="sm" disabled={act.isPending} onClick={() => act.mutate({ action: 'CALL', id: c.id })}>📞 {L('Call me', 'كلّموني')}</Button>}
                      </div>
                    )}
                    {c.choices?.level && c.choices.fit === 'OK' && <p className="text-xs text-slate-500">{L('Level', 'المستوى')}: {c.choices.level.name}</p>}
                    {c.choices?.fit === 'OK' && c.choices.groups.map((g) => <GroupRow key={g.id} g={g} busy={act.isPending} onBook={() => act.mutate({ action: 'BOOK', ids: [c.id], groupId: g.id })} label={L('Book', 'احجز')} />)}
                    {c.choices?.fit === 'OK' && !c.choices.groups.length && (
                      <div className="rounded-lg bg-amber-50 p-2 text-sm text-amber-900">
                        {L('No group has a seat right now.', 'مفيش جروب فيه مكان دلوقتي.')}
                        <Button size="sm" className="ms-2" disabled={act.isPending} onClick={() => act.mutate({ action: 'BOOK', ids: [c.id], groupId: null })}>{L('Join the waiting list', 'سجّلونا في قايمة الانتظار')}</Button>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2 pt-1">
                      {card.offer.kind === 'TRIAL' && !['NOT_SUITABLE', 'NO_COURSE'].includes(c.choices?.fit ?? '') && (c.trialAsked ? <span className="text-xs text-emerald-800">✅ {L('Trial asked: we will call you', 'طلبتوا الحصة التجريبية: هنكلّمكم')}</span>
                        : <Button size="sm" variant="outline" disabled={act.isPending} onClick={() => act.mutate({ action: 'TRIAL', id: c.id })}>🎯 {L('A free trial session first', 'حصة تجريبية الأول')}</Button>)}
                      {c.choices?.fit === 'OK' && c.choices.groups.length > 0 && <Button size="sm" variant="ghost" disabled={act.isPending} onClick={async () => { if (await ask(L('No time suits? We put you on the waiting list of this level and tell you when a new time opens.', 'مفيش ميعاد مناسب؟ هنسجّلكم في قايمة انتظار المستوى ده وهنبلّغكم أول ما ميعاد جديد يفتح.'))) act.mutate({ action: 'BOOK', ids: [c.id], groupId: null }) }}>{L('No time suits', 'مفيش ميعاد مناسب')}</Button>}
                      <Button size="sm" variant="ghost" className="text-slate-500" onClick={() => setNo({ ids: [c.id], reasons: card.reasons })}>{L('No, thank you', 'لأ شكرًا')}</Button>
                    </div>
                  </>
                )}
              </div>
            ))}
          </section>
        )
      })}
      {no && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-3 sm:items-center" onClick={() => setNo(null)}>
          <div className="w-full max-w-sm space-y-2 rounded-2xl bg-white p-4" onClick={(e) => e.stopPropagation()}>
            <p className="font-semibold text-slate-900">{L('What is the reason? It helps us do better.', 'إيه السبب؟ بيساعدنا نتحسّن.')}</p>
            {no.reasons.map((r) => (
              <Button key={r.key} variant="outline" className="w-full justify-start" disabled={act.isPending} onClick={() => act.mutate({ action: 'NO', ids: no.ids, reason: r.key }, { onSuccess: () => setNo(null) })}>{L(r.en || r.ar, r.ar)}</Button>
            ))}
            <Button variant="ghost" className="w-full" onClick={() => setNo(null)}>{L('Back', 'رجوع')}</Button>
          </div>
        </div>
      )}
    </div>
  )
}

function GroupRow({ g, onBook, busy, label }: { g: Group; onBook: () => void; busy: boolean; label: string }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-2">
      <div className="min-w-0 text-sm">
        <p className="font-medium text-slate-900">{g.online ? `🌐 ${L('Online', 'أونلاين')}` : `📍 ${g.campusName}`}{g.own ? ` · ${L('your branch', 'فرعكم')}` : ''}</p>
        <p className="text-xs text-slate-600">{when(g)}{g.startDate ? ` · ${L('starts', 'بيبدأ')} ${dayText(firstMeetingDay(g.startDate, g.slots))}` : ''}{g.price != null ? ` · ${money(g.price)}` : ''}{g.free != null ? ` · ${L(`${g.free} seat(s) left`, g.free === 1 ? 'فاضل مكان واحد' : g.free === 2 ? 'فاضل مكانين' : `فاضل ${g.free} ${g.free <= 10 ? 'أماكن' : 'مكان'}`)}` : ''}</p>
      </div>
      <Button size="sm" disabled={busy} onClick={onBook}>{busy ? <Loader2 className="h-4 w-4 animate-spin" /> : label}</Button>
    </div>
  )
}
