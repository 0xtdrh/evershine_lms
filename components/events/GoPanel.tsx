'use client'

/**
 * «Continue in a group» — the tab of one event (owner 21/12): on / off for this event, the coach's level and word for each
 * child, where each offer stands, «send now», the numbers (S1622–S1626) and this event's own choices.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2, Rocket, Send } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { FoldSection } from '@/components/ui/fold-section'
import { mergeGo, type GoLayer, type GoSettings } from '@/lib/events/go-rules'
import type { GoFunnel } from '@/lib/events/go-rules'
import { GoForm, type GoSettingsView } from './special/GoForm'
import { money } from './labels'

interface Kid { attendeeId: string; name: string; days: number; status: string | null; reason: string | null; coachLevelId: string | null; coachNote: string | null; until: string | null; sentAt: string | null; openedAt: string | null; remindCount: number; crmAt: string | null; trialAt: string | null; code: string | null; booking: { status: string; group: string | null } | null }
interface Panel {
  on: boolean; ownSwitch: boolean | null; kind: string; closed: boolean; settings: GoSettings; layers: { company: GoLayer; campus: GoLayer; event: GoLayer }
  courses: { slug: string; title: string }[]; levels: { id: string; name: string }[]; tests: { slug: string; title: string }[]; offerText: string; children: Kid[]
  report: (GoFunnel & { groupsMoney: number; compare: { id: string; titleAr: string; titleEn: string; day: string; came: number; continued: number; rate: number }[]; windowDays: number; retentionDays: number }) | null
}
const STATUS = (): Record<string, [string, string]> => ({
  NEW: [L('Coach wrote', 'المدرّب كتب'), 'PENDING'], OFFERED: [L('Offer sent', 'العرض اتبعت'), 'ACTIVE'], BOOKED: [L('Booked from the offer', 'حجز من العرض'), 'DONE'],
  ELSEWHERE: [L('Booked another way', 'حجز بطريقة تانية'), 'DONE'], DECLINED: [L('Said no', 'قال لأ'), 'CANCELLED'], EXPIRED: [L('Offer ended', 'العرض خلص'), 'PENDING'], SKIPPED: [L('No offer', 'مفيش عرض'), 'PENDING'],
})
const SKIP = (): Record<string, string> => ({ STUDENT: L('already a student', 'طالب بالفعل'), SCHOOL: L('came with a school', 'جه مع مدرسة'), DAYS: L('few days', 'أيام قليلة'), AGE: L('age', 'السن'), NO_FAMILY: L('no family contact', 'مفيش رقم للعيلة') })

export function GoPanel({ id }: { id: string }) {
  useI18n()
  const qc = useQueryClient()
  const key = ['event-go', id]
  const { data, isLoading } = useQuery({ queryKey: key, queryFn: () => fetchApi<Panel>(`/api/events/${id}/go`) })
  const lists = useQuery({ queryKey: ['event-go-settings'], queryFn: () => fetchApi<GoSettingsView>('/api/events/go-settings') })
  const [layer, setLayer] = useState<GoLayer>({})
  const [own, setOwn] = useState<'' | 'on' | 'off'>('')
  useEffect(() => { if (data) { setLayer(data.layers.event); setOwn(data.ownSwitch == null ? '' : data.ownSwitch ? 'on' : 'off') } }, [data])
  const post = useMutation({
    mutationFn: (b: Record<string, unknown>) => fetchApi<{ sent?: number }>(`/api/events/${id}/go`, { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r, b) => { qc.invalidateQueries({ queryKey: key }); if (b.action === 'SEND') notify.success(L(`Sent to ${r.sent ?? 0} children`, `اتبعت لـ ${r.sent ?? 0} طفل`)) },
    onError: (e: Error) => notify.error(e.message),
  })
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/events/${id}/go`, { method: 'PUT', body: JSON.stringify({ ...layer, ...(own ? { on: own === 'on' } : {}) }) }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: key }); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  const r = data.report
  const unsent = data.children.some((k) => k.status === 'OFFERED' && !k.sentAt)
  const base = mergeGo(data.layers.company, data.layers.campus)
  const stat = STATUS()
  return (
    <div className="space-y-3">
      <section className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/60 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="flex items-center gap-1 font-semibold text-emerald-900"><Rocket className="h-4 w-4" /> {L('Continue in a group', 'كمّل في جروب')}</h3>
          <StatusPill status={data.on ? 'ACTIVE' : 'PENDING'}>{data.on ? L('On for this event', 'شغّال للفعالية دي') : L('Off for this event', 'مقفول للفعالية دي')}</StatusPill>
        </div>
        <p className="text-sm text-emerald-900">{data.on ? (data.closed ? L('The families of the children who came get the groups that suit them.', 'عيلات الأطفال اللي حضروا بيوصلهم الجروبات المناسبة.') : L('When you close the event, the families of the children who came get the groups that suit them.', 'لما تقفل الفعالية، عيلات الأطفال اللي حضروا هيوصلهم الجروبات المناسبة.')) : L('Turn it on from this event\'s choices below.', 'شغّله من إعدادات الفعالية تحت.')} {data.offerText}</p>
        {!data.settings.groups.slug && data.on && <p className="text-sm font-semibold text-amber-800">⚠️ {L('Choose the course that comes after it (below), or no groups are shown.', 'اختار الكورس اللي بعده (تحت)، وإلا مفيش جروبات هتظهر.')}</p>}
        {data.closed && unsent && <Button size="sm" disabled={post.isPending} onClick={() => post.mutate({ action: 'SEND' })}><Send className="me-1 h-4 w-4" /> {L('Send the offers now', 'ابعت العروض دلوقتي')}</Button>}
      </section>

      {r && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <p className="font-semibold text-slate-900">{L(`Continued in a group: ${r.continued} of ${r.came} children (${r.rate}%)`, `كمّل في جروب: ${r.continued} من ${r.came} طفل (${r.rate}%)`)}</p>
          <div className="grid grid-cols-3 gap-2 text-center text-xs sm:grid-cols-6">
            {[[L('Came', 'حضر'), r.came], [L('Offer sent', 'وصلهم العرض'), r.offered], [L('Opened', 'فتحوا الكارت'), r.opened], [L('Took the test', 'عملوا الاختبار'), r.tested], [L('Booked', 'حجزوا'), r.booked + r.elsewhere], [L('Paid', 'دفعوا'), r.paid]].map(([t, v]) => (
              <div key={String(t)} className="rounded-lg bg-slate-50 p-2"><p className="text-lg font-bold text-slate-900">{v}</p><p className="text-slate-600">{t}</p></div>
            ))}
          </div>
          <p className="text-sm text-slate-700">{L(`From the offer: ${r.booked} · another way: ${r.elsewhere} · waiting list: ${r.queued} · said no: ${r.declined} · ended with no answer: ${r.expired} · still open: ${r.waiting}`, `من العرض: ${r.booked} · بطريقة تانية: ${r.elsewhere} · قايمة الانتظار: ${r.queued} · قالوا لأ: ${r.declined} · خلص من غير رد: ${r.expired} · لسه مفتوح: ${r.waiting}`)}</p>
          <p className="text-sm text-slate-700">💰 {L(`The groups brought in their first 3 months: ${money(r.groupsMoney)}`, `دخل الجروبات من المعسكر في أول 3 شهور: ${money(r.groupsMoney)}`)}</p>
          {r.keptKnown > 0 && <p className="text-sm text-slate-700">{L(`Still learning after ${r.retentionDays} days: ${r.kept} of ${r.keptKnown}`, `لسه بيتعلّموا بعد ${r.retentionDays} يوم: ${r.kept} من ${r.keptKnown}`)}</p>}
          {Object.keys(r.reasons).length > 0 && <p className="text-sm text-slate-700">{L('Why «no»', 'أسباب «لأ»')}: {Object.entries(r.reasons).map(([k, v]) => `${data.settings.reasons.find((x) => x.key === k)?.ar ?? k} (${v})`).join(' · ')}</p>}
          {Object.keys(r.skipped).length > 0 && <p className="text-xs text-slate-500">{L('No offer', 'مفيش عرض')}: {Object.entries(r.skipped).map(([k, v]) => `${SKIP()[k] ?? k} (${v})`).join(' · ')}</p>}
          {r.compare.length > 0 && (
            <div className="text-sm">
              <p className="font-medium text-slate-800">{L('Earlier camps', 'المعسكرات اللي قبله')}</p>
              {r.compare.map((c) => <p key={c.id} className="text-slate-600">{L(c.titleEn || c.titleAr, c.titleAr)} · {c.continued}/{c.came} ({c.rate}%)</p>)}
            </div>
          )}
        </section>
      )}

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <p className="font-semibold text-slate-900">{L('The children', 'الأطفال')}</p>
        <p className="text-xs text-slate-500">{L('The coach may write the suggested level and a word for each child — before or after the closing.', 'المدرّب يقدر يكتب المستوى المقترح وكلمة لكل طفل، قبل القفل أو بعده.')}</p>
        {data.children.map((k) => (
          <div key={k.attendeeId} className="space-y-1.5 rounded-xl border border-slate-200 p-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-medium text-slate-900">{k.name} <span className="text-xs text-slate-500">· {L(`${k.days} days`, `${k.days} يوم`)}</span></p>
              {k.status && <StatusPill status={stat[k.status]?.[1] ?? 'PENDING'}>{stat[k.status]?.[0] ?? k.status}{k.status === 'SKIPPED' && k.reason ? `: ${SKIP()[k.reason] ?? k.reason}` : ''}{k.status === 'DECLINED' && k.reason ? `: ${data.settings.reasons.find((x) => x.key === k.reason)?.ar ?? k.reason}` : ''}</StatusPill>}
            </div>
            {(k.booking || k.openedAt || k.until || k.trialAt || k.crmAt) && <p className="text-xs text-slate-600">{[k.booking?.group && `${L('Group', 'الجروب')}: ${k.booking.group}`, k.booking && !k.booking.group && L('on the waiting list', 'في قايمة الانتظار'), k.booking?.group && k.booking.status === 'REVIEW' && L('waits for the branch to confirm', 'مستني تأكيد الفرع'), k.booking?.status === 'HOLD' && L('not paid yet', 'لسه مادفعش'), k.openedAt && L('opened the card', 'فتح الكارت'), k.until && `${L('until', 'لحد')} ${k.until}`, k.remindCount > 0 && L(`${k.remindCount} reminder`, `${k.remindCount} تذكير`), k.trialAt && L('asked for a trial or a call', 'طلب حصة تجريبية أو مكالمة'), k.crmAt && L('call task made', 'اتعملت مهمة مكالمة')].filter(Boolean).join(' · ')}</p>}
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <select className="h-9 rounded-md border border-slate-200 bg-white px-2 text-sm" value={k.coachLevelId ?? ''} disabled={!data.levels.length} onChange={(e) => post.mutate({ action: 'COACH', attendeeId: k.attendeeId, levelId: e.target.value || null })}>
                <option value="">{data.levels.length ? L('Suggested level: as the course / test', 'المستوى المقترح: زي الكورس / الاختبار') : L('Choose the course first', 'اختار الكورس الأول')}</option>
                {data.levels.map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
              </select>
              <Input defaultValue={k.coachNote ?? ''} placeholder={L('A word from the coach', 'كلمة من المدرّب')} onBlur={(e) => { if (e.target.value !== (k.coachNote ?? '')) post.mutate({ action: 'COACH', attendeeId: k.attendeeId, note: e.target.value }) }} />
            </div>
          </div>
        ))}
      </section>

      <FoldSection id="event-go-own" title={L('This event\'s choices', 'إعدادات الفعالية دي')} hint={L('Anything not changed here follows the branch and the company (events › settings).', 'أي حاجة مش متغيّرة هنا بتمشي زي الفرع والشركة (الفعاليات › الإعدادات).')}>
        <div className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
          <div>
            <label className="mb-0.5 block text-xs text-slate-600">{L('The offer for this event', 'العرض للفعالية دي')}</label>
            <select className="h-10 w-full rounded-md border border-slate-200 bg-white px-2 text-sm sm:w-72" value={own} onChange={(e) => setOwn(e.target.value as '' | 'on' | 'off')}>
              <option value="">{L('As the settings (by the kind of event)', 'زي الإعدادات (حسب نوع الفعالية)')}</option><option value="on">{L('On', 'شغّال')}</option><option value="off">{L('Off', 'مقفول')}</option>
            </select>
          </div>
          <GoForm forEvent base={base} layer={layer} onChange={setLayer} lists={{ courses: data.courses, tests: data.tests, users: lists.data?.users ?? [] }} />
          <Button disabled={save.isPending} onClick={() => save.mutate()}>{save.isPending ? <Loader2 className="me-1 h-4 w-4 animate-spin" /> : null}{L('Save', 'احفظ')}</Button>
        </div>
      </FoldSection>
    </div>
  )
}
