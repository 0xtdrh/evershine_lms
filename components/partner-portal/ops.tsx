'use client'

/**
 * Partners B2-b: the portal's «requests» screen (this session cannot be held, our days off, problems) and «family
 * payments» (only while the body is the one that collects).
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarOff, CalendarX2, CheckCircle2, MessageSquareWarning, UserX } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { STATE_LABELS, TOPIC_LABELS, type IssueTopic, type RequestState } from '@/lib/partner-portal/ops-rules'
import { dayText, Empty, Failed, get, Loading, send } from './bits'
import { PartnerIncidents } from './incidents'

interface Req { id: string; kind: 'CANCEL' | 'DAYS_OFF' | 'ISSUE' | 'TEACH_OFF'; mine: boolean; group: string | null; place: string | null; day: string | null; dayTo: string | null; urgent: boolean; topic: string | null; text: string; state: RequestState; answer: string | null }
interface Ops {
  requests: Req[]; groups: { id: string; name: string }[]
  can: { act: boolean; cancel: boolean; daysOff: boolean; issue: boolean; collect: boolean }
  cancelRule: 'ASK' | 'DIRECT' | 'CLOSED'; cancelPerMonth: number; noticeHours: number; cancelledThisMonth: number; issueTopics: IssueTopic[]
  /** schools part و: per group, what the body may pick when its own teacher is away */
  absence: { byGroup: Record<string, string[]>; labels: Record<string, { en: string; ar: string }> } | null
}
const TONE: Record<RequestState, 'wait' | 'good' | 'bad' | 'off'> = { OPEN: 'wait', APPROVED: 'good', REFUSED: 'bad', DONE: 'good' }
const failText = (e: unknown) => { const m = e instanceof Error ? e.message : ''; return m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m || L('Something went wrong', 'حصلت مشكلة') }
const field = 'mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-sm'

export function OpsScreen({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pp-ops', as], queryFn: () => get<Ops>('/api/partner-portal/ops', as) })
  const [form, setForm] = useState<'cancel' | 'daysOff' | 'issue' | 'teacherOff' | null>(null)
  const [f, setF] = useState({ groupId: '', day: '', text: '', from: '', to: '', name: '', topic: '', option: '' })
  const act = useMutation({
    mutationFn: (body: Record<string, unknown>) => send('/api/partner-portal/ops', as, 'POST', body),
    onSuccess: () => { notify.success(L('Sent', 'اتبعت')); setForm(null); setF({ groupId: '', day: '', text: '', from: '', to: '', name: '', topic: '', option: '' }); qc.invalidateQueries({ queryKey: ['pp-ops', as] }) },
    onError: (e) => notify.error(failText(e)),
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  const placeIssues = d.requests.filter((r) => r.kind === 'ISSUE' && !r.mine && r.state === 'OPEN')
  const rest = d.requests.filter((r) => !placeIssues.includes(r))
  const absLabel = (o: string | null) => (o && d.absence?.labels[o] ? L(d.absence.labels[o].en, d.absence.labels[o].ar) : '')
  const title = (r: Req) => r.kind === 'TEACH_OFF' ? `${L('Our teacher is away', 'مدرّستنا غايبة')} — ${absLabel(r.topic)}` : r.kind === 'CANCEL' ? L('Session cannot be held', 'حصة مش هتنفع') : r.kind === 'DAYS_OFF' ? L('Days off', 'أيام إجازة') : r.topic && TOPIC_LABELS[r.topic as IssueTopic] ? L(TOPIC_LABELS[r.topic as IssueTopic].en, TOPIC_LABELS[r.topic as IssueTopic].ar) : L('Problem', 'مشكلة')
  const when = (r: Req) => (r.day ? (r.dayTo && r.dayTo !== r.day ? `${dayText(r.day, locale)} ← ${dayText(r.dayTo, locale)}` : dayText(r.day, locale)) : '')
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Requests', 'الطلبات')}</h2>
      <PartnerIncidents as={as} />

      {placeIssues.length > 0 && (
        <section className="space-y-2">
          <h3 className="text-sm font-bold text-rose-800">{L('Our instructor reported a problem in your place', 'المدرب بلّغ عن مشكلة في المكان عندك')}</h3>
          {placeIssues.map((r) => (
            <div key={r.id} className="rounded-2xl border border-rose-200 bg-white p-3">
              <p className="text-sm font-semibold text-slate-900">{title(r)}{r.place ? ` · ${r.place}` : ''}</p>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{r.text}</p>
              {d.can.act && <Button size="sm" className="mt-2 h-10" disabled={act.isPending} onClick={() => act.mutate({ action: 'solve', id: r.id })}><CheckCircle2 className="me-1 h-4 w-4" />{L('Solved', 'اتحلّت')}</Button>}
            </div>
          ))}
        </section>
      )}

      {d.can.act && !form && (
        <div className="grid gap-2 sm:grid-cols-2">
          {d.can.cancel && <Button variant="outline" className="h-11 justify-start" onClick={() => setForm('cancel')}><CalendarX2 className="me-2 h-4 w-4" />{L('A session cannot be held', 'حصة مش هتنفع')}</Button>}
          {d.can.daysOff && <Button variant="outline" className="h-11 justify-start" onClick={() => setForm('daysOff')}><CalendarOff className="me-2 h-4 w-4" />{L('Our days off / exams', 'إجازاتنا / امتحاناتنا')}</Button>}
          {d.can.issue && <Button variant="outline" className="h-11 justify-start" onClick={() => setForm('issue')}><MessageSquareWarning className="me-2 h-4 w-4" />{L('Report a problem', 'بلّغ عن مشكلة')}</Button>}
          {d.absence && d.groups.length > 0 && <Button variant="outline" className="h-11 justify-start" data-testid="teacher-off" onClick={() => setForm('teacherOff')}><UserX className="me-2 h-4 w-4" />{L('Our teacher is away', 'مدرّستنا غايبة')}</Button>}
        </div>
      )}

      {form === 'cancel' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-600">{d.cancelRule === 'DIRECT'
            ? L(`By our agreement a session is cancelled at once with ${d.noticeHours} hours notice, up to ${d.cancelPerMonth} a month (used: ${d.cancelledThisMonth}). It is made up later and the families are told.`, `حسب اتفاقنا الحصة بتتلغي على طول لو قبلها بـ ${arCount(d.noticeHours, AR_NOUN.hour)}، لحد ${d.cancelPerMonth} في الشهر (اتستخدم: ${d.cancelledThisMonth}). بتتعوّض بعدين والأهالي بيتبلّغوا.`)
            : L(`TechNova answers your request. Less than ${d.noticeHours} hours before the session it goes as urgent. A cancelled session is made up and the families are told.`, `TechNova بترد على طلبك. لو قبل الحصة بأقل من ${arCount(d.noticeHours, AR_NOUN.hour)} بيتبعت عاجل. الحصة الملغية بتتعوّض والأهالي بيتبلّغوا.`)}</p>
          <label className="block text-xs text-slate-600">{L('Group', 'الجروب')}
            <select value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })} className={field}>
              <option value="">{L('Choose', 'اختار')}</option>
              {d.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label className="block text-xs text-slate-600">{L('Day of the session', 'يوم الحصة')}<Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} className="mt-1 h-11" /></label>
          <label className="block text-xs text-slate-600">{L('Reason', 'السبب')}<textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={1000} rows={3} className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm" /></label>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={act.isPending || !f.groupId || !f.day || f.text.trim().length < 5} onClick={() => act.mutate({ action: 'cancel', groupId: f.groupId, day: f.day, text: f.text })}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}
      {form === 'daysOff' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-600">{L('Once we approve, sessions on those days move by themselves and the families are told.', 'بعد موافقتنا الحصص في الأيام دي بتتأجل لوحدها والأهالي بيتبلّغوا.')}</p>
          <div className="grid grid-cols-2 gap-2">
            <label className="text-xs text-slate-600">{L('From', 'من')}<Input type="date" value={f.from} onChange={(e) => setF({ ...f, from: e.target.value, to: f.to || e.target.value })} className="mt-1 h-11" /></label>
            <label className="text-xs text-slate-600">{L('To', 'لحد')}<Input type="date" value={f.to} onChange={(e) => setF({ ...f, to: e.target.value })} className="mt-1 h-11" /></label>
          </div>
          <label className="block text-xs text-slate-600">{L('What are these days?', 'الأيام دي إيه؟')}<Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={120} placeholder={L('Mid-year exams', 'امتحانات نص السنة')} className="mt-1 h-11" /></label>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={act.isPending || !f.from || !f.to || f.name.trim().length < 3} onClick={() => act.mutate({ action: 'daysOff', from: f.from, to: f.to, name: f.name })}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}
      {form === 'teacherOff' && d.absence && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-xs text-slate-600">{L('Tell us early. You choose what happens from what our agreement allows; TechNova confirms.', 'بلّغنا بدري. بتختار اللي يحصل من اللي اتفاقنا بيسمح بيه، وTechNova بتأكد.')}</p>
          <label className="block text-xs text-slate-600">{L('Group', 'الجروب')}
            <select value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value, option: '' })} className={field}>
              <option value="">{L('Choose', 'اختار')}</option>
              {d.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}
            </select>
          </label>
          <label className="block text-xs text-slate-600">{L('Day of the session', 'يوم الحصة')}<Input type="date" value={f.day} onChange={(e) => setF({ ...f, day: e.target.value })} className="mt-1 h-11" /></label>
          {f.groupId && (
            <fieldset className="space-y-1" data-testid="teacher-off-options">
              <legend className="text-xs text-slate-600">{L('What should happen?', 'يحصل إيه؟')}</legend>
              {(d.absence.byGroup[f.groupId] ?? []).map((o) => (
                <label key={o} className="flex min-h-11 items-center gap-2 rounded-md border border-slate-200 px-2 text-sm"><input type="radio" name="teacher-off" checked={f.option === o} onChange={() => setF({ ...f, option: o })} />{absLabel(o)}</label>
              ))}
            </fieldset>
          )}
          <label className="block text-xs text-slate-600">{L('Note (optional)', 'ملاحظة (اختياري)')}<textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={1000} rows={2} className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm" /></label>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={act.isPending || !f.groupId || !f.day || !f.option} onClick={() => act.mutate({ action: 'teacherOff', groupId: f.groupId, day: f.day, option: f.option, text: f.text })}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}
      {form === 'issue' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <label className="block text-xs text-slate-600">{L('What is the problem about?', 'المشكلة في إيه؟')}
            <select value={f.topic} onChange={(e) => setF({ ...f, topic: e.target.value })} className={field}>
              <option value="">{L('Choose', 'اختار')}</option>
              {d.issueTopics.map((t) => <option key={t} value={t}>{L(TOPIC_LABELS[t].en, TOPIC_LABELS[t].ar)}</option>)}
            </select>
          </label>
          <label className="block text-xs text-slate-600">{L('Describe it', 'اوصفها')}<textarea value={f.text} onChange={(e) => setF({ ...f, text: e.target.value })} maxLength={1000} rows={3} className="mt-1 w-full rounded-md border border-slate-300 p-2 text-sm" /></label>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={act.isPending || !f.topic || f.text.trim().length < 5} onClick={() => act.mutate({ action: 'issue', topic: f.topic, text: f.text })}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}

      {!rest.length ? (!placeIssues.length && <Empty>{L('Nothing here yet', 'لسه مفيش حاجة هنا')}</Empty>) : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {rest.map((r) => (
            <li key={r.id} className="px-3 py-2.5">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-slate-900">{title(r)}{r.group ? ` · ${r.group}` : ''}</p>
                  <p className="text-xs text-slate-500">{[when(r), r.place].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  {r.urgent && r.state === 'OPEN' && <StatusPill tone="bad">{L('Urgent', 'عاجل')}</StatusPill>}
                  <StatusPill tone={TONE[r.state]}>{L(STATE_LABELS[r.state].en, STATE_LABELS[r.state].ar)}</StatusPill>
                </div>
              </div>
              <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{r.text}</p>
              {r.answer && <p className="mt-1 whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-sm text-slate-700"><span className="font-semibold">{r.mine ? 'TechNova: ' : L('You: ', 'إنت: ')}</span>{r.answer.includes(' · ') ? L(r.answer.split(' · ')[0], r.answer.split(' · ')[1]) : r.answer}</p>}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

// ── family payments (the body collects) ──────────────────────────────────────
interface Collect {
  invoices: { id: string; number: string; child: string; group: string; due: number; waiting: number; whole?: boolean; dueDate: string | null }[]
  notes: { id: string; child: string; amount: number; method: string; paidOn: string; status: 'PENDING' | 'CONFIRMED' | 'REFUSED'; note: string | null; receipt: string | null }[]
  canAct: boolean
}
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`

export function CollectScreen({ as, home }: { as: string | null; home: { today: string } }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pp-collect', as], queryFn: () => get<Collect>('/api/partner-portal/collect', as) })
  const [open, setOpen] = useState<string | null>(null)
  const [amount, setAmount] = useState('')
  const [search, setSearch] = useState('')
  const note = useMutation({
    mutationFn: (invoiceId: string) => send('/api/partner-portal/collect', as, 'POST', { invoiceId, amount: Number(amount), method: 'Cash', paidOn: home.today }),
    onSuccess: () => { notify.success(L('Noted — TechNova will confirm and send the receipt', 'اتسجّلت — TechNova هتأكد وتبعت الإيصال')); setOpen(null); qc.invalidateQueries({ queryKey: ['pp-collect', as] }) },
    onError: (e) => notify.error(failText(e)),
  })
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  const rows = d.invoices.filter((i) => !search.trim() || i.child.includes(search.trim()) || i.group.includes(search.trim()))
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Family payments', 'تحصيل الأهالي')}</h2>
      <p className="rounded-2xl border border-slate-200 bg-white p-3 text-xs text-slate-600">{L('When a family pays you, note it here on the same day. TechNova confirms it and the family gets the receipt from the system.', 'لما عيلة تدفعلك سجّلها هنا في نفس اليوم. TechNova بتأكدها والعيلة بيوصلها الإيصال من السيستم.')}</p>
      {d.invoices.length > 8 && <Input value={search} onChange={(e) => setSearch(e.target.value)} placeholder={L('Search by child or group', 'دوّر باسم الطفل أو الجروب')} className="h-11" />}
      {!rows.length ? <Empty>{L('No unpaid invoices', 'مفيش فواتير مش مدفوعة')}</Empty> : (
        <ul className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200 bg-white">
          {rows.map((i) => (
            <li key={i.id} className="px-3 py-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{i.child}</p>
                  <p className="truncate text-xs text-slate-500">{[i.group, i.dueDate ? L(`due ${dayText(i.dueDate, locale)}`, `الميعاد ${dayText(i.dueDate, locale)}`) : ''].filter(Boolean).join(' · ')}</p>
                </div>
                <div className="shrink-0 text-end">
                  <p className="text-sm font-bold tabular-nums text-slate-900">{egp(i.due)}</p>
                  {i.waiting > 0 && <p className="text-xs text-amber-700">{L(`${i.waiting} waiting`, `${i.waiting} مستني تأكيد`)}</p>}
                </div>
              </div>
              {d.canAct && i.due - i.waiting > 0.009 && open !== i.id && <Button size="sm" variant="outline" className="mt-2 h-10" onClick={() => { setOpen(i.id); setAmount(String(Math.round((i.due - i.waiting) * 100) / 100)) }}>{L('I received a payment', 'استلمت دفعة')}</Button>}
              {open === i.id && (
                <div className="mt-2 flex items-end gap-2">
                  <label className="flex-1 text-xs text-slate-600">{L('Amount (cash, today)', 'المبلغ (كاش، النهارده)')}<Input inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} className="mt-1 h-11" /></label>
                  <Button className="h-11" disabled={note.isPending || !(Number(amount) > 0)} onClick={() => note.mutate(i.id)}>{L('Save', 'احفظ')}</Button>
                  <Button variant="outline" className="h-11" onClick={() => setOpen(null)}>{L('Cancel', 'إلغاء')}</Button>
                </div>
              )}
              {open === i.id && i.whole && <p className="mt-1 text-xs text-slate-500">{L('This group is paid in one go: write the whole amount.', 'الجروب ده بيتدفع مرة واحدة: اكتب المبلغ كله.')}</p>}
            </li>
          ))}
        </ul>
      )}
      {d.notes.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h3 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">{L('What you noted', 'اللي سجّلته')}</h3>
          <ul className="divide-y divide-slate-100">
            {d.notes.map((n) => (
              <li key={n.id} className="px-3 py-2.5 text-sm">
                <div className="flex items-center justify-between gap-3">
                  <span className="min-w-0 truncate text-slate-700">{n.child} · {egp(n.amount)} · {dayText(n.paidOn, locale)}</span>
                  <StatusPill tone={n.status === 'CONFIRMED' ? 'good' : n.status === 'REFUSED' ? 'bad' : 'wait'}>{n.status === 'CONFIRMED' ? L('Confirmed', 'اتأكدت') : n.status === 'REFUSED' ? L('Not confirmed', 'ماتأكدتش') : L('Waiting', 'مستنية')}</StatusPill>
                </div>
                {(n.receipt || n.note) && <p className="mt-0.5 text-xs text-slate-500">{[n.receipt, n.note].filter(Boolean).join(' · ')}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
