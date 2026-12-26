'use client'

/**
 * Partners B3: the portal's «registration» screen (a child / a trial / the waiting list / a class list in Excel, «students
 * you brought», notices from TechNova, a request or complaint to TechNova) and the «reports» screen (month + term impact).
 */
import { useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { FileSpreadsheet, Megaphone, Printer, UserPlus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { ASK_KINDS, ASK_LABELS, LEAD_KIND_LABELS, LEAD_STATE_LABELS, type LeadKind, type LeadState } from '@/lib/partner-portal/growth-rules'
import { dayText, Empty, Failed, get, Loading, Num, pctTone, send } from './bits'
import { PartnerAlbum } from './album'

interface Growth {
  leads: { id: string; kind: LeadKind; child: string; className: string | null; mobile: string; state: LeadState; at: string; fromList: boolean }[]
  counts: { all: number; enrolled: number; waiting: number }
  /** children waiting for a group at the body's own places */
  queues: { key: string; course: string; place: string; count: number; needed: number; children: string[] }[]
  groups: { id: string; name: string }[]
  brought: { students: number; active: number; counted: number; incentive: number; perStudent: number; months: number }
  waitingAsk: boolean; waitingForGroup: number
  notices: { id: string; title: string; body: string; at: string; read: boolean }[]
  asks: { id: string; number: string | null; kind: string; state: string; text: string; answer: string | null; at: string }[]
  can: { act: boolean; classList: boolean }
}
const TONE: Record<LeadState, 'wait' | 'good' | 'bad' | 'off'> = { NEW: 'wait', CONTACTED: 'wait', ENROLLED: 'good', DROPPED: 'off' }
const failText = (e: unknown) => { const m = e instanceof Error ? e.message : ''; return m.includes(' · ') ? L(m.split(' · ')[0], m.split(' · ')[1]) : m || L('Something went wrong', 'حصلت مشكلة') }
const field = 'mt-1 h-11 w-full rounded-md border border-slate-300 bg-white px-2 text-sm'
const EMPTY = { kind: 'REGISTER' as LeadKind, childName: '', phone: '', birthDate: '', parentName: '', className: '', groupId: '', note: '' }
const ASK_STATE: Record<string, { en: string; ar: string }> = { NEW: { en: 'Received', ar: 'وصلنا' }, IN_PROGRESS: { en: 'Being handled', ar: 'بنشتغل عليه' }, RESOLVED: { en: 'Solved', ar: 'اتحل' }, CLOSED: { en: 'Closed', ar: 'اتقفل' } }

export function RegisterScreen({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['pp-growth', as], queryFn: () => get<Growth>('/api/partner-portal/growth', as) })
  const [form, setForm] = useState<'lead' | 'list' | 'ask' | null>(null)
  const [f, setF] = useState(EMPTY)
  const [askF, setAskF] = useState({ kind: '', text: '' })
  const [file, setFile] = useState<{ name: string; data: string; good: number; bad: { row: number; message: string }[] } | null>(null)
  const [show, setShow] = useState(15)
  const pick = useRef<HTMLInputElement>(null)
  const done = (msg: string) => { notify.success(msg); setForm(null); setF(EMPTY); setAskF({ kind: '', text: '' }); setFile(null); qc.invalidateQueries({ queryKey: ['pp-growth', as] }) }
  const act = useMutation({ mutationFn: (body: Record<string, unknown>) => send<{ added?: number; twice?: number }>('/api/partner-portal/growth', as, 'POST', body), onError: (e) => notify.error(failText(e)) })
  const check = useMutation({
    mutationFn: (v: { name: string; data: string }) => send<{ good: number; bad: { row: number; message: string }[] }>('/api/partner-portal/growth', as, 'POST', { action: 'classList', data: v.data, check: true }).then((r) => ({ ...v, ...r })),
    onSuccess: (r) => setFile(r), onError: (e) => notify.error(failText(e)),
  })
  const choose = (file0: File | undefined) => {
    if (!file0) return
    if (file0.size > 1_000_000) { notify.error(L('The file is larger than 1 MB', 'الملف أكبر من 1 ميجا')); return }
    const r = new FileReader()
    r.onload = () => check.mutate({ name: file0.name, data: String(r.result).split(',')[1] ?? '' })
    r.readAsDataURL(file0)
  }
  if (q.isLoading) return <Loading />
  if (q.error || !q.data) return <Failed error={q.error} />
  const d = q.data
  const unread = d.notices.filter((n) => !n.read)
  return (
    <div className="space-y-3">
      <h2 className="text-lg font-bold text-slate-900">{L('Registration', 'التسجيل')}</h2>

      {unread.map((n) => (
        <section key={n.id} className="rounded-2xl border border-blue-200 bg-blue-50 p-3">
          <p className="flex items-center gap-2 text-sm font-bold text-blue-900"><Megaphone className="h-4 w-4" />{n.title}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-blue-900">{n.body}</p>
          {d.can.act && <Button size="sm" variant="outline" className="mt-2 h-10" disabled={act.isPending} onClick={() => act.mutate({ action: 'notice.read', id: n.id }, { onSuccess: () => qc.invalidateQueries({ queryKey: ['pp-growth', as] }) })}>{L('I read it', 'قريته')}</Button>}
        </section>
      ))}

      <div className="grid grid-cols-3 gap-2">
        <Num label={L('You sent', 'بعتّهم')} value={d.counts.all} />
        <Num label={L('Enrolled', 'اتسجّلوا')} value={d.counts.enrolled} tone="good" />
        <Num label={L('Asked to wait', 'طلبات انتظار')} value={d.counts.waiting} tone={d.waitingAsk ? 'wait' : undefined} />
      </div>
      {d.waitingAsk && <p className="rounded-2xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900">{L(`${d.counts.waiting} children are waiting — enough for a new group. We were told and will call you.`, `فيه ${arCount(d.counts.waiting, AR_NOUN.child)} في الانتظار — يكفّوا جروب جديد. وصلنا تنبيه وهنكلّمك.`)}</p>}

      {d.queues.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="pp-queues">
          <h3 className="text-sm font-bold text-slate-900">{L('Waiting for a group at your place', 'مستنيين جروب عندك')}</h3>
          {d.queues.map((w) => (
            <details key={w.key} className="rounded-xl border border-slate-200">
              <summary className="flex min-h-11 cursor-pointer items-center justify-between gap-2 px-3 py-2 text-sm"><span className="min-w-0 font-semibold text-slate-900">{w.course} · {w.place}</span><span className="shrink-0 text-xs text-slate-600">{L(`${w.count} of ${w.needed}`, `${w.count} من ${w.needed}`)}</span></summary>
              <ol className="list-decimal space-y-1 px-3 pb-3 ps-8 text-sm text-slate-700">{w.children.map((c, i) => <li key={i}>{c}</li>)}</ol>
            </details>
          ))}
        </section>
      )}

      {(d.brought.students > 0 || d.brought.perStudent > 0) && (
        <section className="rounded-2xl border border-slate-200 bg-white p-3">
          <h3 className="text-sm font-bold text-slate-900">{L('Students you brought', 'الطلاب اللي جبتهم')}</h3>
          <p className="mt-1 text-sm text-slate-700">{L(`${d.brought.students} joined through you · ${d.brought.active} are in a group now · ${d.brought.counted} stayed ${d.brought.months} month(s) or more`, `${d.brought.students} دخلوا عن طريقك · ${d.brought.active} في جروب دلوقتي · ${d.brought.counted} كمّلوا ${arCount(d.brought.months, AR_NOUN.month)} أو أكتر`)}</p>
          {d.brought.perStudent > 0 && <p className="mt-1 text-sm font-semibold text-emerald-700">{L(`Your incentive so far: ${d.brought.incentive} EGP (${d.brought.perStudent} for each one who stays)`, `الحافز بتاعك لحد دلوقتي: ${d.brought.incentive} ج.م (${d.brought.perStudent} لكل واحد يكمّل)`)}</p>}
        </section>
      )}

      {d.can.act && !form && (
        <div className="grid gap-2 sm:grid-cols-3">
          <Button className="h-11 justify-start" onClick={() => setForm('lead')}><UserPlus className="me-2 h-4 w-4" />{L('Register a child', 'سجّل طفل')}</Button>
          {d.can.classList && <Button variant="outline" className="h-11 justify-start" onClick={() => setForm('list')}><FileSpreadsheet className="me-2 h-4 w-4" />{L('A class list (Excel)', 'قايمة فصل (Excel)')}</Button>}
          <Button variant="outline" className="h-11 justify-start" onClick={() => setForm('ask')}><Megaphone className="me-2 h-4 w-4" />{L('A request to TechNova', 'طلب أو شكوى لـ TechNova')}</Button>
        </div>
      )}

      {form === 'lead' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap gap-2">
            {(['REGISTER', 'TRIAL', 'WAITING'] as LeadKind[]).map((k) => (
              <button key={k} type="button" onClick={() => setF({ ...f, kind: k })} className={`min-h-10 rounded-full border px-3 text-sm ${f.kind === k ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300 text-slate-700'}`}>{L(LEAD_KIND_LABELS[k].en, LEAD_KIND_LABELS[k].ar)}</button>
            ))}
          </div>
          <p className="text-xs text-slate-500">{L('Our team calls the family and finishes the registration with them. The mobile is used for that only.', 'فريقنا بيكلّم العيلة ويكمّل التسجيل معاهم. الموبايل بيتستخدم لكده بس.')}</p>
          <div className="grid gap-2 sm:grid-cols-2">
            <label className="text-xs text-slate-600">{L('Child\'s name', 'اسم الطفل')}<Input value={f.childName} onChange={(e) => setF({ ...f, childName: e.target.value })} maxLength={120} className="mt-1 h-11" /></label>
            <label className="text-xs text-slate-600">{L('Parent\'s mobile', 'موبايل ولي الأمر')}<Input value={f.phone} onChange={(e) => setF({ ...f, phone: e.target.value })} inputMode="tel" dir="ltr" maxLength={20} placeholder="01xxxxxxxxx" className="mt-1 h-11" /></label>
            <label className="text-xs text-slate-600">{L('Parent\'s name (optional)', 'اسم ولي الأمر (اختياري)')}<Input value={f.parentName} onChange={(e) => setF({ ...f, parentName: e.target.value })} maxLength={120} className="mt-1 h-11" /></label>
            <label className="text-xs text-slate-600">{L('Birth date (optional)', 'تاريخ الميلاد (اختياري)')}<Input type="date" value={f.birthDate} onChange={(e) => setF({ ...f, birthDate: e.target.value })} className="mt-1 h-11" /></label>
            {d.groups.length > 0 && (
              <label className="text-xs text-slate-600 sm:col-span-2">{L('Group wanted (optional)', 'الجروب المطلوب (اختياري)')}
                <select value={f.groupId} onChange={(e) => setF({ ...f, groupId: e.target.value })} className={field}><option value="">{L('TechNova chooses', 'TechNova تختار')}</option>{d.groups.map((g) => <option key={g.id} value={g.id}>{g.name}</option>)}</select>
              </label>
            )}
            <label className="text-xs text-slate-600 sm:col-span-2">{L('Note (optional)', 'ملاحظة (اختياري)')}<Input value={f.note} onChange={(e) => setF({ ...f, note: e.target.value })} maxLength={300} className="mt-1 h-11" /></label>
          </div>
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={act.isPending || f.childName.trim().length < 2 || f.phone.trim().length < 10} onClick={() => act.mutate({ action: 'lead', ...f }, { onSuccess: () => done(L('Sent — our team will call the family', 'اتبعت — فريقنا هيكلّم العيلة')) })}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}

      {form === 'list' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <p className="text-sm text-slate-700">{L('An Excel file (.xlsx): the first row has the column names — «child name» and «mobile» are a must; «class», «parent name» and «birth date» are optional. Up to 300 children.', 'ملف Excel (.xlsx): أول صف فيه أسماء الأعمدة — «اسم الطفل» و«الموبايل» لازم؛ «الفصل» و«اسم ولي الأمر» و«تاريخ الميلاد» اختياري. لحد 300 طفل.')}</p>
          <input ref={pick} type="file" accept=".xlsx" className="hidden" onChange={(e) => { choose(e.target.files?.[0]); e.target.value = '' }} />
          {!file ? <Button variant="outline" className="h-11" disabled={check.isPending} onClick={() => pick.current?.click()}>{check.isPending ? L('Reading…', 'بيقرا…') : L('Choose the file', 'اختار الملف')}</Button> : (
            <div className="space-y-2">
              <p className="text-sm font-semibold text-slate-900">{file.name}: {L(`${file.good} ready to add`, `${file.good} جاهزين يتضافوا`)}{file.bad.length > 0 && <span className="text-rose-700"> · {L(`${file.bad.length} row(s) to fix`, `${file.bad.length} صف محتاج تصليح`)}</span>}</p>
              {file.bad.length > 0 && <ul className="max-h-40 space-y-0.5 overflow-y-auto rounded-xl bg-rose-50 p-2 text-xs text-rose-800">{file.bad.slice(0, 50).map((b) => <li key={b.row}>{L(`Row ${b.row}`, `صف ${b.row}`)}: {b.message.includes(' · ') ? L(b.message.split(' · ')[0], b.message.split(' · ')[1]) : b.message}</li>)}</ul>}
              <div className="flex gap-2">
                <Button className="h-11 flex-1" disabled={act.isPending || !file.good} onClick={() => act.mutate({ action: 'classList', data: file.data }, { onSuccess: (r) => done(L(`${r?.added ?? 0} added${r?.twice ? `, ${r.twice} were already there` : ''}`, `اتضاف ${r?.added ?? 0}${r?.twice ? `، و${r.twice} كانوا موجودين` : ''}`)) })}>{L(`Add the ${file.good}`, `ضيف الـ ${file.good}`)}</Button>
                <Button variant="outline" className="h-11" onClick={() => setFile(null)}>{L('Another file', 'ملف تاني')}</Button>
              </div>
            </div>
          )}
          <Button variant="ghost" className="h-10" onClick={() => { setForm(null); setFile(null) }}>{L('Close', 'اقفل')}</Button>
        </section>
      )}

      {form === 'ask' && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex flex-wrap gap-2">
            {ASK_KINDS.map((k) => <button key={k} type="button" onClick={() => setAskF({ ...askF, kind: k })} className={`min-h-10 rounded-full border px-3 text-sm ${askF.kind === k ? 'border-blue-600 bg-blue-50 font-semibold text-blue-800' : 'border-slate-300 text-slate-700'}`}>{L(ASK_LABELS[k].en, ASK_LABELS[k].ar)}</button>)}
          </div>
          <textarea value={askF.text} onChange={(e) => setAskF({ ...askF, text: e.target.value })} maxLength={2000} rows={4} placeholder={L('Write it in your words', 'اكتبه بكلامك')} className="w-full rounded-md border border-slate-300 p-2 text-sm" />
          <div className="flex gap-2">
            <Button className="h-11 flex-1" disabled={act.isPending || !askF.kind || askF.text.trim().length < 10} onClick={() => act.mutate({ action: 'ask', ...askF }, { onSuccess: () => done(L('Sent — we answer within a working day', 'اتبعت — بنرد خلال يوم عمل')) })}>{L('Send', 'ابعت')}</Button>
            <Button variant="outline" className="h-11" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button>
          </div>
        </section>
      )}

      {!d.leads.length ? <Empty>{L('No child sent yet', 'لسه مابعتّش أي طفل')}</Empty> : (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h3 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">{L('Children you sent', 'الأطفال اللي بعتّهم')}</h3>
          <ul className="divide-y divide-slate-100">
            {d.leads.slice(0, show).map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 px-3 py-2.5">
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">{l.child}</p>
                  <p className="truncate text-xs text-slate-500">{[L(LEAD_KIND_LABELS[l.kind].en, LEAD_KIND_LABELS[l.kind].ar), l.className, dayText(l.at, locale)].filter(Boolean).join(' · ')} · <bdi dir="ltr">{l.mobile}</bdi></p>
                </div>
                <StatusPill tone={TONE[l.state]}>{L(LEAD_STATE_LABELS[l.state].en, LEAD_STATE_LABELS[l.state].ar)}</StatusPill>
              </li>
            ))}
          </ul>
          {d.leads.length > show && <button type="button" className="w-full border-t border-slate-100 py-2.5 text-sm font-semibold text-blue-700" onClick={() => setShow(show + 30)}>{L(`Show more (${d.leads.length - show})`, `اعرض أكتر (${d.leads.length - show})`)}</button>}
        </section>
      )}

      {d.asks.length > 0 && (
        <section className="overflow-hidden rounded-2xl border border-slate-200 bg-white">
          <h3 className="border-b border-slate-100 px-3 py-2 text-sm font-bold text-slate-900">{L('Your requests to TechNova', 'طلباتك لـ TechNova')}</h3>
          <ul className="divide-y divide-slate-100">
            {d.asks.map((a) => (
              <li key={a.id} className="px-3 py-2.5">
                <div className="flex items-center justify-between gap-3">
                  <span className="text-xs text-slate-500">{[a.number, dayText(a.at.slice(0, 10), locale)].filter(Boolean).join(' · ')}</span>
                  <StatusPill tone={a.state === 'RESOLVED' || a.state === 'CLOSED' ? 'good' : 'wait'}>{L((ASK_STATE[a.state] ?? ASK_STATE.NEW).en, (ASK_STATE[a.state] ?? ASK_STATE.NEW).ar)}</StatusPill>
                </div>
                <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700">{a.text}</p>
                {a.answer && <p className="mt-1 whitespace-pre-wrap rounded-xl bg-slate-50 p-2 text-sm text-slate-700"><span className="font-semibold">TechNova: </span>{a.answer}</p>}
              </li>
            ))}
          </ul>
        </section>
      )}

      {d.notices.filter((n) => n.read).length > 0 && (
        <details className="rounded-2xl border border-slate-200 bg-white p-3">
          <summary className="cursor-pointer text-sm font-bold text-slate-900">{L('Earlier notices from TechNova', 'إعلانات TechNova اللي فاتت')}</summary>
          <ul className="mt-2 space-y-2">{d.notices.filter((n) => n.read).map((n) => <li key={n.id} className="text-sm"><p className="font-semibold text-slate-900">{n.title} <span className="text-xs font-normal text-slate-500">{dayText(n.at.slice(0, 10), locale)}</span></p><p className="whitespace-pre-wrap text-slate-700">{n.body}</p></li>)}</ul>
        </details>
      )}
    </div>
  )
}

// ── reports ──────────────────────────────────────────────────────────────────
interface Opinion { answers: number; sessions: number | null; recommend: number | null }
interface Month { ym: string; from: string; to: string; partner: string; totals: { groups: number; students: number; sessionsHeld: number; sessionsCancelled: number; attendancePct: number | null }; groups: { name: string; place: string; level: string; students: number; sessionsHeld: number; sessionsCancelled: number; attendancePct: number | null }[]; certificates: number; opinion: Opinion; logo?: string | null }
interface Impact { partner: string; from: string; to: string; months: { ym: string; students: number; sessionsHeld: number; attendancePct: number | null; certificates: number }[]; totals: { sessionsHeld: number; students: number; certificates: number; attendancePct: number | null }; opinion: Opinion; logo?: string | null; commitment?: Commitment }
interface Commitment { keptPct: number | null; sameInstructorPct: number | null; replyMedianHours: number | null; tone: 'good' | 'ok' | 'bad' | 'none'; facts: { held: number; missed: number; cancelledByUs: number; cancelledByPartner: number; substitutes: number; openRequests: number; replyHours: number[] } }
const monthText = (ym: string, locale: string) => new Date(`${ym}-15T12:00:00Z`).toLocaleDateString(locale === 'ar' ? 'ar-EG-u-nu-latn' : 'en-GB', { month: 'long', year: 'numeric', timeZone: 'Africa/Cairo' })
const pct = (p: number | null) => (p == null ? '—' : `${p}%`)

type ChildrenPart = { learned: { ar: string; en: string; children: number }[]; faces: number; happyPct: number | null; sadPct: number | null }
/** S2488: what the children learned to do alone this month + the children's own faces (from 3 answers; counts, never names). */
function ChildrenLine({ c }: { c?: ChildrenPart | null }) {
  const { locale } = useI18n()
  if (!c || (!c.learned.length && c.happyPct == null)) return null
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3">
      <h3 className="text-sm font-bold text-slate-900">{c.learned.length ? L('What the children learned to do alone', 'الأطفال اتعلّموا يعملوا إيه لوحدهم') : L('What the children said', 'رأي الأطفال')}</h3>
      {c.learned.length > 0 && <ul className="mt-1 space-y-0.5 text-sm text-slate-700">{c.learned.map((m) => <li key={m.en}>✅ {locale === 'ar' ? m.ar : m.en} <span className="text-xs text-slate-500">· {L(`${m.children} child(ren)`, `${m.children} طفل`)}</span></li>)}</ul>}
      {c.happyPct != null && <p className="mt-2 text-sm text-slate-700">😀 {L(`${c.happyPct}% of the children liked the sessions (${c.faces} answers)`, `${c.happyPct}% من الأطفال الحصص عجبتهم (${c.faces} إجابة)`)}</p>}
    </section>
  )
}

function OpinionLine({ o }: { o: Opinion }) {
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-3">
      <h3 className="text-sm font-bold text-slate-900">{L('What parents say', 'رأي الأهالي')}</h3>
      {o.sessions == null ? <p className="mt-1 text-sm text-slate-500">{L('Not enough answers yet (a number shows from 3 answers).', 'لسه مفيش إجابات كفاية (الرقم بيظهر من 3 إجابات).')}</p> : (
        <p className="mt-1 text-sm text-slate-700">{L(`Sessions: ${o.sessions} of 5 from ${o.answers} answers`, `الحصص: ${o.sessions} من 5 من ${o.answers} إجابة`)}{o.recommend != null && ` · ${L(`would recommend: ${o.recommend} of 10`, `يرشّحونا: ${o.recommend} من 10`)}`}</p>
      )}
    </section>
  )
}

export function ReportScreen({ as, home }: { as: string | null; home: { today: string } }) {
  const { locale } = useI18n()
  // S2405: the month's message opens the screen on the right month / the term report (?s=reports&month=YYYY-MM&kind=impact)
  const [ym, setYm] = useState(() => { const m = typeof window !== 'undefined' ? new URLSearchParams(window.location.search).get('month') : null; return m && /^\d{4}-\d{2}$/.test(m) ? m : home.today.slice(0, 7) })
  const [kind, setKind] = useState<'month' | 'impact'>(() => (typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('kind') === 'impact' ? 'impact' : 'month'))
  const q = useQuery({ queryKey: ['pp-report', as, ym, kind], queryFn: () => get<Month | Impact>(`/api/partner-portal/report?month=${ym}${kind === 'impact' ? '&kind=impact' : ''}`, as) })
  const months: string[] = []
  { let y = Number(home.today.slice(0, 4)), m = Number(home.today.slice(5, 7)); for (let i = 0; i < 12; i++) { months.push(`${y}-${String(m).padStart(2, '0')}`); m--; if (m === 0) { m = 12; y-- } } }
  const d = q.data
  return (
    <div id="pp-report" className="space-y-3">
      <style>{'@media print { body * { visibility: hidden } #pp-report, #pp-report * { visibility: visible } #pp-report { position: absolute; inset: 0; padding: 16px } .pp-no-print { display: none !important } }'}</style>
      {/* S2405: the printed page (PDF) carries both logos */}
      <div className="hidden items-center justify-between gap-3 border-b border-slate-300 pb-2 print:flex" data-testid="report-print-head">
        <img src="/brand/bglogo.png" alt="TechNova" className="h-12 w-auto" />
        <p className="text-sm font-bold text-slate-900">{kind === 'impact' ? L('Term report', 'تقرير الترم') : L('Monthly report', 'التقرير الشهري')}</p>
        {d && 'logo' in d && d.logo ? <img src={d.logo} alt="" className="h-12 w-auto" /> : <span />}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-bold text-slate-900">{kind === 'impact' ? L('Impact report', 'تقرير الأثر') : L('Monthly report', 'التقرير الشهري')}</h2>
        <Button variant="outline" className="pp-no-print h-10" onClick={() => window.print()}><Printer className="me-1 h-4 w-4" />{L('Print / PDF', 'اطبع / PDF')}</Button>
      </div>
      <PartnerAlbum as={as} />
      <div className="pp-no-print flex flex-wrap gap-2">
        <select value={ym} onChange={(e) => setYm(e.target.value)} className="h-11 rounded-md border border-slate-300 bg-white px-2 text-sm">{months.map((m) => <option key={m} value={m}>{monthText(m, locale)}</option>)}</select>
        <div className="flex overflow-hidden rounded-md border border-slate-300 text-sm">
          <button type="button" onClick={() => setKind('month')} className={`h-11 px-3 ${kind === 'month' ? 'bg-blue-600 font-semibold text-white' : 'bg-white text-slate-700'}`}>{L('The month', 'الشهر')}</button>
          <button type="button" onClick={() => setKind('impact')} className={`h-11 px-3 ${kind === 'impact' ? 'bg-blue-600 font-semibold text-white' : 'bg-white text-slate-700'}`}>{L('The term (4 months)', 'الترم (4 شهور)')}</button>
        </div>
      </div>
      {q.isLoading ? <Loading /> : q.error || !d ? <Failed error={q.error} /> : 'groups' in d ? (
        <>
          <p className="text-sm text-slate-600">{d.partner} · {monthText(d.ym, locale)}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label={L('Children', 'الأطفال')} value={d.totals.students} />
            <Num label={L('Sessions held', 'حصص اتعملت')} value={d.totals.sessionsHeld} />
            <Num label={L('Attendance', 'الحضور')} value={pct(d.totals.attendancePct)} tone={pctTone(d.totals.attendancePct)} />
            <Num label={L('Certificates', 'شهادات')} value={d.certificates} />
          </div>
          {!d.groups.length ? <Empty>{L('No sessions this month', 'مفيش حصص في الشهر ده')}</Empty> : (
            <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
              <table className="w-full min-w-[440px] text-sm">
                <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2 text-start">{L('Group', 'الجروب')}</th><th className="p-2 text-start">{L('Children', 'أطفال')}</th><th className="p-2 text-start">{L('Held', 'اتعملت')}</th><th className="p-2 text-start">{L('Cancelled', 'اتلغت')}</th><th className="p-2 text-start">{L('Attendance', 'الحضور')}</th></tr></thead>
                <tbody className="divide-y divide-slate-100">{d.groups.map((g) => <tr key={g.name + g.place}><td className="p-2"><p className="font-semibold text-slate-900">{g.name}</p><p className="text-xs text-slate-500">{g.level}</p></td><td className="p-2 tabular-nums">{g.students}</td><td className="p-2 tabular-nums">{g.sessionsHeld}</td><td className="p-2 tabular-nums">{g.sessionsCancelled}</td><td className="p-2 tabular-nums">{pct(g.attendancePct)}</td></tr>)}</tbody>
              </table>
            </div>
          )}
          <ChildrenLine c={(d as { children?: ChildrenPart | null }).children} />
          <OpinionLine o={d.opinion} />
        </>
      ) : (
        <>
          <p className="text-sm text-slate-600">{d.partner} · {monthText(d.from, locale)} ← {monthText(d.to, locale)}</p>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Num label={L('Children reached', 'أطفال وصلنالهم')} value={d.totals.students} />
            <Num label={L('Sessions held', 'حصص اتعملت')} value={d.totals.sessionsHeld} />
            <Num label={L('Attendance', 'الحضور')} value={pct(d.totals.attendancePct)} tone={pctTone(d.totals.attendancePct)} />
            <Num label={L('Certificates', 'شهادات')} value={d.totals.certificates} />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-slate-200 bg-white">
            <table className="w-full min-w-[310px] text-sm">
              <thead className="bg-slate-50 text-xs text-slate-500"><tr><th className="p-2 text-start">{L('Month', 'الشهر')}</th><th className="p-2 text-start">{L('Children', 'أطفال')}</th><th className="p-2 text-start">{L('Sessions', 'حصص')}</th><th className="p-2 text-start">{L('Attendance', 'الحضور')}</th><th className="p-2 text-start">{L('Certificates', 'شهادات')}</th></tr></thead>
              <tbody className="divide-y divide-slate-100">{d.months.map((m) => <tr key={m.ym}><td className="p-2 font-semibold text-slate-900">{monthText(m.ym, locale)}</td><td className="p-2 tabular-nums">{m.students}</td><td className="p-2 tabular-nums">{m.sessionsHeld}</td><td className="p-2 tabular-nums">{pct(m.attendancePct)}</td><td className="p-2 tabular-nums">{m.certificates}</td></tr>)}</tbody>
            </table>
          </div>
          {d.commitment && <CommitmentBlock c={d.commitment} />}
          <ChildrenLine c={(d as { children?: ChildrenPart | null }).children} />
          <OpinionLine o={d.opinion} />
        </>
      )}
    </div>
  )
}

/** S2424: how well TechNova kept its word in the term (sessions kept, same instructor, how fast we answered). */
function CommitmentBlock({ c }: { c: Commitment }) {
  if (c.tone === 'none' && c.sameInstructorPct == null && c.replyMedianHours == null) return null
  const f = c.facts
  const hours = (h: number) => (h < 24 ? L(`${h} h`, `${h} ساعة`) : L(`${Math.round(h / 24)} day(s)`, arCount(Math.round(h / 24), AR_NOUN.day)))
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="pp-commitment">
      <h3 className="text-sm font-bold text-slate-900">{L('Our commitment', 'التزامنا معاكم')}</h3>
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <Num label={L('Sessions kept', 'حصص اتعملت في ميعادها')} value={c.keptPct == null ? '—' : `${c.keptPct}%`} tone={c.tone === 'good' ? 'good' : c.tone === 'bad' ? 'bad' : undefined} />
        <Num label={L('Same instructor', 'نفس المدرب')} value={c.sameInstructorPct == null ? '—' : `${c.sameInstructorPct}%`} />
        <Num label={L('Our reply (middle)', 'ردنا على طلباتكم')} value={c.replyMedianHours == null ? '—' : hours(c.replyMedianHours)} />
      </div>
      <p className="text-xs text-slate-500">
        {L(`${f.held} held · ${f.missed + f.cancelledByUs} not held by us · ${f.cancelledByPartner} cancelled by you (not counted) · ${f.substitutes} with a substitute`,
          `${f.held} اتعملت · ${f.missed + f.cancelledByUs} ماتعملتش من ناحيتنا · ${f.cancelledByPartner} لغيتوها انتو (مش محسوبة) · ${f.substitutes} بمدرب بديل`)}
        {f.openRequests ? L(` · ${f.openRequests} request(s) still open`, ` · ${f.openRequests} طلب لسه مفتوح`) : ''}
      </p>
    </section>
  )
}
