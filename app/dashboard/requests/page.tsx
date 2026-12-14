'use client'

/**
 * Phase 2 (owner 28/11): the family's requests for a child — freeze (coming back), stop, or change the time / way — and
 * coming back (pick a group from the suggestions, staff confirm). Parents for their children; a student 18+ (or with no
 * parent) for himself. Mobile first.
 */

import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { useEffect, useState } from 'react'
import { useSearchParams } from 'next/navigation'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, dayName, useI18n } from '@/lib/i18n/client'
import { KIND_LABEL, REASONS, REASON_LABEL, type Kind } from '@/lib/student-requests/rules'
import { compactSlots } from '@/lib/groups/slot-text'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { ask } from '@/components/ui/confirm-dialog'
import { ArrowLeftRight, Loader2, PauseCircle, Play, StopCircle } from 'lucide-react'

interface Group { groupId: string; kind?: string; label: string; course: string | null; level: string | null; position: number; endsAt: string | null }
interface Suggestion { id: string; label: string; place: string; online: boolean; slots: { dayOfWeek: number; time: string }[]; full: boolean; gap: number; fit: string; ok: boolean }
interface Req { id: string; kind: Kind; status: string; reason: string; timing: string; returnDate: string | null; effectiveAt: string | null; returnLabel: string | null; returnSession: number | null; returnedAt: string | null; expiredAt: string | null; decisionNote: string | null; createdAt: string }
interface View { rows: Req[]; groups: Group[]; back: { id: string; label: string | null; session: number | null; asked: string | null; suggestions: Suggestion[] } | null; settings: { allowMidCycle: boolean; allowRefund?: boolean; freezeMaxDays: number; freezePerYear?: number } }
interface Kid { id: string; name: string }

const day = (d: string | null, ar: boolean) => (d ? new Date(d).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'Africa/Cairo' }) : '—')
const STATUS: Record<string, [string, string, string]> = {
  PENDING: ['Waiting for the branch', 'مستني رد الفرع', 'bg-amber-100 text-amber-800'],
  APPROVAL: ['Waiting for the manager', 'مستني موافقة المدير', 'bg-amber-100 text-amber-800'],
  DONE: ['Done', 'اتعمل', 'bg-emerald-100 text-emerald-800'],
  KEPT: ['Staying', 'مكمّل', 'bg-sky-100 text-sky-800'],
  REJECTED: ['Not accepted', 'ماتقبلش', 'bg-rose-100 text-rose-800'],
  CANCELLED: ['Cancelled', 'اتلغى', 'bg-slate-100 text-slate-600'],
}

function SuggestionList({ items, pick, value }: { items: Suggestion[]; pick: (id: string) => void; value: string }) {
  const { locale } = useI18n()
  // S66: «يوميًا 4:00 م» / «السبت والاتنين 5:00 م»
  const slotText = (slots: { dayOfWeek: number; time: string }[]) => compactSlots(slots, dayName, locale === 'ar')
  if (!items.length) return <p className="rounded-xl border border-dashed p-3 text-sm text-slate-500">{L('No group of this level right now — the branch will offer a waiting list, a One-to-One or the recorded lessons.', 'مفيش جروب للمستوى ده دلوقتي — الفرع هيعرض عليك قايمة انتظار أو One-to-One أو الدروس المسجلة.')}</p>
  return (
    <div className="space-y-2">
      {items.map((g) => (
        <button key={g.id} type="button" disabled={!g.ok} onClick={() => pick(g.id)} className={`w-full rounded-xl border p-3 text-start transition ${value === g.id ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200 bg-white'} ${g.ok ? 'active:scale-[0.99]' : 'opacity-50'}`}>
          <p className="text-sm font-semibold text-slate-900">{g.label} · {g.online ? L('Online', 'أونلاين') : g.place}</p>
          <p className="text-xs text-slate-500">{slotText(g.slots) || '—'}</p>
          <p className={`mt-1 text-xs ${g.fit === 'SAME_POINT' ? 'text-emerald-700' : 'text-slate-600'}`}>
            {g.fit === 'SAME_POINT' ? L('At the same point ✓', 'عند نفس النقطة ✓') : g.gap > 0 ? L(`${g.gap} session(s) ahead — the missed lessons open for catching up`, `سابق بـ ${arCount(g.gap, AR_NOUN.session)} — الدروس اللي فاتت بتتفتح يذاكرها`) : L(`${-g.gap} session(s) behind — repeats a little`, `ورا بـ ${-g.gap} حصة — هيعيد شوية`)}
            {g.full ? ` · ${L('full: waiting list', 'مليان: انتظار')}` : ''}
          </p>
        </button>
      ))}
    </div>
  )
}

export default function RequestsPage() {
  const { locale, dir } = useI18n()
  // T12 (12/12): an adult student sends his own request — the text talks to him, not about «your child»
  const self = useSession().data?.user?.role === 'STUDENT'
  const ar = locale === 'ar'
  const qc = useQueryClient()
  const sp = useSearchParams()
  const { data: kids } = useQuery({ queryKey: ['request-kids'], queryFn: () => fetchApi<Kid[]>('/api/passport/me') })
  const [studentId, setStudentId] = useState('')
  useEffect(() => { setStudentId(sp.get('s') || kids?.[0]?.id || '') }, [sp, kids])
  const { data: v, isLoading, error } = useQuery({ queryKey: ['family-requests', studentId], queryFn: () => fetchApi<View>(`/api/student-requests/family?s=${studentId}`), enabled: !!studentId, retry: false })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['family-requests', studentId] }); qc.invalidateQueries({ queryKey: ['parent-home'] }) }

  const [kind, setKind] = useState<Kind | null>(null)
  const [reason, setReason] = useState('')
  const [note, setNote] = useState('')
  const [timing, setTiming] = useState<'CYCLE_END' | 'NOW'>('CYCLE_END')
  const [returnDate, setReturnDate] = useState('')
  const [group, setGroup] = useState('')
  const [wantedMode, setWantedMode] = useState('')
  const [target, setTarget] = useState('')
  const [back, setBack] = useState('')
  const reset = () => { setKind(null); setReason(''); setNote(''); setTiming('CYCLE_END'); setReturnDate(''); setTarget(''); setWantedMode('') }
  useEffect(() => { if (v?.groups.length === 1) setGroup(v.groups[0].groupId) }, [v])
  // U05 (12/12): one suggested group to come back to = already chosen (the button was grey until a tap on the only card)
  useEffect(() => { const sg = v?.back?.suggestions; if (sg?.length === 1 && sg[0].ok && !back) setBack(sg[0].id) }, [v, back])

  const send = useMutation({
    mutationFn: () => fetchApi('/api/student-requests', { method: 'POST', body: JSON.stringify({ studentId, classSectionId: group && !(kind === 'FREEZE' && v?.groups.find((x) => x.groupId === group)?.kind === 'RECORDED') ? group : null, kind, reason, note: note || null, timing, returnDate: kind === 'FREEZE' ? returnDate : null, wantedMode: kind === 'CHANGE' ? wantedMode || null : null, targetGroupId: kind === 'CHANGE' ? target || null : null }) }),
    // T04 (12/12): a request beyond the rules is not refused — it waits for a manager; say so and why
    onSuccess: (r: unknown) => {
      const ex = ((r as { exceptions?: string[] } | null)?.exceptions ?? [])
      const why = [
        ex.includes('FREEZE_TOO_LONG') && L(`longer than ${v?.settings.freezeMaxDays ?? 60} days`, `أطول من ${v?.settings.freezeMaxDays ?? 60} يوم`),
        ex.includes('FREEZE_TOO_MANY') && L(`more than ${v?.settings.freezePerYear ?? 2} freezes this year`, `أكتر من ${v?.settings.freezePerYear ?? 2} تجميد في السنة`),
        ex.includes('MID_CYCLE') && L('from the middle of the month', 'من نص الشهر'),
      ].filter(Boolean)
      if (why.length) notify.success(L(`Sent — it needs a manager's approval (${why.join(', ')}); the branch will call you`, `اتبعت — محتاج موافقة المدير (${why.join('، ')})، والفرع هيكلّمك`))
      else notify.success(L('Sent — the branch will call you', 'اتبعت — الفرع هيكلّمك'))
      reset(); refresh()
    }, onError: (e: Error) => notify.error(e.message),
  })
  const cancel = useMutation({ mutationFn: (id: string) => fetchApi(`/api/student-requests/${id}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  const askBack = useMutation({
    mutationFn: () => fetchApi(`/api/student-requests/${v!.back!.id}/return`, { method: 'POST', body: JSON.stringify({ groupId: back }) }),
    onSuccess: () => { notify.success(L('Sent — the branch confirms the place', 'اتبعت — الفرع هيأكد المكان')); refresh() }, onError: (e: Error) => notify.error(e.message),
  })
  // suggestions for CHANGE come from the same list the staff see (groups of the same level, closest first)
  const g = v?.groups.find((x) => x.groupId === group)
  const { data: changeOpts } = useQuery({ queryKey: ['change-opts', group], queryFn: () => fetchApi<Suggestion[]>(`/api/student-requests/family/suggest?s=${studentId}&g=${group}`), enabled: kind === 'CHANGE' && !!group })

  if (!studentId) return <p className="text-sm text-slate-500">{kids && !kids.length ? L('No student here.', 'مفيش طالب هنا.') : <Loader2 className="h-5 w-5 animate-spin" />}</p>
  if (error) return <p className="rounded-xl bg-amber-50 p-4 text-sm text-amber-900">{(error as Error).message}</p>
  if (isLoading || !v) return <div className="mx-auto max-w-xl"><PageSkeleton variant="form" rows={4} /></div>
  const open = v.rows.find((r) => r.status === 'PENDING' || r.status === 'APPROVAL')
  // owner 12/12: a recorded course is left out of a freeze
  const pick = kind === 'FREEZE' ? v.groups.filter((x) => x.kind !== 'RECORDED') : v.groups
  const frozen = v.rows.find((r) => r.kind === 'FREEZE' && r.status === 'DONE' && !r.returnedAt && !r.expiredAt)

  return (
    <div className="mx-auto max-w-xl space-y-5" dir={dir}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-bold text-slate-900">{L('Freeze, stop or change', 'تجميد أو إيقاف أو تغيير')}</h1>
        {(kids?.length ?? 0) > 1 && <select className="h-10 rounded-xl border px-3 text-sm" value={studentId} onChange={(e) => { setStudentId(e.target.value); reset() }}>{kids!.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>}
      </div>

      {/* coming back */}
      {v.back && (
        <section className="space-y-3 rounded-2xl border border-sky-200 bg-sky-50/60 p-4">
          <p className="flex items-center gap-2 font-semibold text-sky-900"><Play className="h-5 w-5" /> {L('Come back', 'الرجوع')}</p>
          <p className="text-sm text-slate-700">{(self ? L('Where you reached:', 'إنت وصلت لحد:') : L('Where your child reached:', 'نقطة الرجوع في المنهج:'))} <b>{v.back.label}</b>{v.back.session ? ` · ${L(`session ${v.back.session}`, `الحصة ${v.back.session}`)}` : ''}{frozen?.returnDate ? ` · ${L('expected back', 'الرجوع المتوقع')} ${day(frozen.returnDate, ar)}` : ''}</p>
          {v.back.asked ? <p className="rounded-xl bg-white p-3 text-sm text-amber-800">{L('You chose a group — the branch is confirming the place.', 'اخترت جروب — الفرع بيأكد المكان.')}</p> : (
            <>
              <p className="text-xs text-slate-500">{(self ? L('Groups of the same level, the closest to where you stopped first:', 'جروبات نفس المستوى، الأقرب لمكان ما وقفت الأول:') : L('Groups of the same level, the closest to where your child stopped first:', 'جروبات نفس المستوى، الأقرب لنقطة الرجوع الأول:'))}</p>
              <SuggestionList items={v.back.suggestions} value={back} pick={setBack} />
              <Button className="min-h-11 w-full" disabled={!back || askBack.isPending} onClick={() => askBack.mutate()}>{L('Ask to come back to this group', 'اطلب الرجوع للجروب ده')}</Button>
            </>
          )}
        </section>
      )}

      {open ? (
        <section className="space-y-2 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm">
          <p className="font-semibold text-amber-900">{L(KIND_LABEL[open.kind].en, KIND_LABEL[open.kind].ar)} · {L(STATUS[open.status][0], STATUS[open.status][1])}</p>
          <p className="text-amber-800">{L('The branch will call you before deciding.', 'الفرع هيكلّمك قبل ما يقرر.')}</p>
          <Button variant="outline" size="sm" disabled={cancel.isPending} onClick={async () => { if (await ask(L('Cancel this request?', 'تلغي الطلب ده؟'))) cancel.mutate(open.id) }}>{L('Cancel the request', 'الغي الطلب')}</Button>
        </section>
      ) : !frozen && v.groups.length > 0 && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4">
          <div className="grid grid-cols-3 gap-2">
            {([['FREEZE', PauseCircle], ['STOP', StopCircle], ['CHANGE', ArrowLeftRight]] as const).filter(([k]) => k !== 'FREEZE' || v.groups.some((x) => x.kind !== 'RECORDED')).map(([k, Icon]) => (
              <button key={k} type="button" onClick={() => setKind(k)} className={`flex min-h-20 flex-col items-center justify-center gap-1 rounded-2xl border p-2 text-center text-xs font-medium ${kind === k ? 'border-[#1E7FA0] bg-sky-50 text-sky-900' : 'border-slate-200 text-slate-700'}`}>
                <Icon className="h-6 w-6 text-[#1E7FA0]" aria-hidden />{L(KIND_LABEL[k].en, KIND_LABEL[k].ar)}
              </button>
            ))}
          </div>
          {kind && (
            <>
              <p className="rounded-xl bg-slate-50 p-3 text-xs text-slate-600">
                {kind === 'FREEZE' ? (self ? L('Freeze: you keep your place in the curriculum and get priority when coming back. No new invoices meanwhile.', 'تجميد: إنت بتحتفظ بمكانك في المنهج وليك أولوية لما ترجع، ومفيش فواتير جديدة طول المدة.') : L('Freeze: your child keeps the place in the curriculum and gets priority when coming back. No new invoices meanwhile.', 'تجميد: ابنك بيحتفظ بمكانه في المنهج وليه أولوية لما يرجع، ومفيش فواتير جديدة طول المدة.'))
                  : kind === 'STOP' ? (self ? L('Stop: you leave the group. Where you reached is kept if you ever come back.', 'إيقاف: إنت بتخرج من الجروب، ومكانك في المنهج بيتحفظ لو رجعت في أي وقت.') : L('Stop: your child leaves the group. Where your child reached is kept if you ever come back.', 'إيقاف: ابنك بيخرج من الجروب، ومكانه في المنهج بيتحفظ لو رجعتوا في أي وقت.'))
                  : L('Change: another time or way at the same point of the curriculum.', 'تغيير: معاد أو طريقة تانية عند نفس النقطة في المنهج.')}
              </p>
              {kind === 'FREEZE' && v.groups.some((x) => x.kind === 'RECORDED') && <p className="rounded-xl bg-slate-50 p-2 text-xs text-slate-600">{L('Recorded courses are not frozen: they stay open as they are.', 'الكورس المسجّل مابيتجمّدش: بيفضل مفتوح زي ما هو.')}</p>}
              {pick.length > 1 && (
                <select className="h-11 w-full rounded-xl border px-3 text-sm" value={group} onChange={(e) => setGroup(e.target.value)}>
                  <option value="">{kind === 'CHANGE' ? L('Which group?', 'أنهي جروب؟') : L('All the groups', 'كل الجروبات')}</option>
                  {pick.map((x) => <option key={x.groupId} value={x.groupId}>{x.course} · {x.level} ({x.label})</option>)}
                </select>
              )}
              <select className="h-11 w-full rounded-xl border px-3 text-sm" value={reason} onChange={(e) => setReason(e.target.value)}>
                <option value="">{L('Why?', 'ليه؟')}</option>
                {REASONS.map((r) => <option key={r} value={r}>{L(REASON_LABEL[r].en, REASON_LABEL[r].ar)}</option>)}
              </select>
              {kind === 'FREEZE' && <label className="block space-y-1 text-sm"><span>{L(`Expected return day (up to ${v.settings.freezeMaxDays} days)`, `يوم الرجوع المتوقع (لحد ${arCount(v.settings.freezeMaxDays, AR_NOUN.day)})`)}</span><DateInput className="h-11 w-full" value={returnDate} onChange={(e) => setReturnDate(e.target.value)} /></label>}
              {kind !== 'CHANGE' && (
                <div className="space-y-1 text-sm">
                  <label className="flex min-h-10 items-center gap-2"><input type="radio" checked={timing === 'CYCLE_END'} onChange={() => setTiming('CYCLE_END')} /> {L(`At the end of the paid month${g?.endsAt ? ` (${day(g.endsAt, ar)})` : ''}`, `آخر الشهر المدفوع${g?.endsAt ? ` (${day(g.endsAt, ar)})` : ''}`)}</label>
                  <label className="flex min-h-10 items-center gap-2"><input type="radio" checked={timing === 'NOW'} onChange={() => setTiming('NOW')} /> {L('From now', 'من دلوقتي')}{!v.settings.allowMidCycle && <span className="text-xs text-amber-700">· {L('needs the manager\'s approval', 'محتاج موافقة المدير')}</span>}</label>
                  {/* final test wave 2 (12/12, T08): say before sending that the paid month is not given back while the branch's rule is off */}
                  {timing === 'NOW' && !v.settings.allowRefund && <p className="rounded-lg bg-amber-50 px-3 py-2 text-xs text-amber-800">{L('The money already paid for this month is not given back (branch policy) — unless the manager decides otherwise.', 'فلوس الشهر المدفوعة مابترجعش (سياسة الفرع) — إلا لو المدير قرر غير كده.')}</p>}
                </div>
              )}
              {kind === 'CHANGE' && (
                <div className="space-y-2">
                  <select className="h-11 w-full rounded-xl border px-3 text-sm" value={wantedMode} onChange={(e) => setWantedMode(e.target.value)}>
                    <option value="">{L('Another time in a group (choose below)', 'معاد تاني في جروب (اختار تحت)')}</option>
                    <option value="ONLINE">{L('Online', 'أونلاين')}</option>
                    <option value="ONE_TO_ONE">One-to-One</option>
                    <option value="RECORDED">{L('Recorded course', 'كورس مسجّل')}</option>
                    <option value="BRANCH">{L('Another branch', 'فرع تاني')}</option>
                  </select>
                  {group ? <SuggestionList items={changeOpts ?? []} value={target} pick={setTarget} /> : <p className="text-xs text-slate-500">{L('Choose the group first.', 'اختار الجروب الأول.')}</p>}
                </div>
              )}
              <textarea className="min-h-20 w-full rounded-xl border p-3 text-sm" maxLength={1000} placeholder={L('Anything the branch should know (optional)', 'أي حاجة الفرع لازم يعرفها (اختياري)')} value={note} onChange={(e) => setNote(e.target.value)} />
              <Button className="min-h-11 w-full" disabled={!reason || send.isPending || (kind === 'FREEZE' && !returnDate) || (kind === 'CHANGE' && !target && !wantedMode)} onClick={() => send.mutate()}>{send.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{L('Send the request', 'ابعت الطلب')}</Button>
            </>
          )}
        </section>
      )}

      {v.rows.length > 0 && (
        <section className="space-y-2">
          <p className="text-sm font-semibold text-slate-700">{L('Previous requests', 'الطلبات اللي فاتت')}</p>
          {v.rows.map((r) => (
            <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
              <div className="flex items-center justify-between gap-2"><p className="font-medium text-slate-900">{L(KIND_LABEL[r.kind].en, KIND_LABEL[r.kind].ar)}</p><span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[r.status]?.[2] ?? ''}`}>{L(STATUS[r.status]?.[0] ?? r.status, STATUS[r.status]?.[1] ?? r.status)}</span></div>
              <p className="text-xs text-slate-500">{day(r.createdAt, ar)} · {L((REASON_LABEL as Record<string, { en: string; ar: string }>)[r.reason]?.en ?? r.reason, (REASON_LABEL as Record<string, { en: string; ar: string }>)[r.reason]?.ar ?? r.reason)}{r.effectiveAt ? ` · ${L('from', 'من')} ${day(r.effectiveAt, ar)}` : ''}{r.returnedAt ? ` · ${L('came back', 'رجع')} ${day(r.returnedAt, ar)}` : ''}{r.expiredAt ? ` · ${L('became a stop', 'اتحوّل إيقاف')}` : ''}</p>
              {r.decisionNote && <p className="mt-1 text-xs text-slate-600">“{r.decisionNote}”</p>}
            </div>
          ))}
        </section>
      )}
    </div>
  )
}
