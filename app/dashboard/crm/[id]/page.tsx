'use client'

/**
 * 6-4 CRM: one contact's file — the journey (from the real data), 🔥, the next step, call / WhatsApp + what happened,
 * «not now» until a day, «not interested» with a reason, who it is given to, tasks, the forms they sent, the timeline.
 */
import { waHref } from '@/lib/ui/whatsapp'
import { use, useState } from 'react'
import Link from 'next/link'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowRight, Phone, MessageCircle, Clock, CheckCircle2, Circle } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { STAGES, sourceName, type Heat, type NextStep } from '@/lib/crm/journey'
import { BodyPanels } from '@/components/crm/BodyPanels'
import { EVENT_TEXT, HEAT_CLASS, KIND_TEXT, LOST_TEXT, OUTCOME_TEXT, STATUS_TEXT, fmtWhen, heatBadge, stageText, t3, type Options } from '@/components/crm/labels'

type Contact = {
  id: string; kind: string; name: string; orgName: string | null; phone: string | null; email: string | null; status: string; stage: string; score: number; heat: Heat
  step: NextStep & { dueAt: string | null }; owner: { id: string; displayName: string | null } | null; ownerId: string | null; campusId: string | null; guardianId: string | null; partnerId: string | null
  firstSource: string | null; lastSource: string | null; campaign: string | null; notNowUntil: string | null; lostReason: string | null; note: string | null; createdAt: string; firstDueAt: string | null; firstContactAt: string | null
  children: { firstName?: string }[] | null
  familyStop?: 'DECEASED' | 'NO_CONTACT' | null
  waits: { id: string; child: string; course: string; branch: string; since: string; queue: string }[]
  events: { id: string; kind: string; outcome: string | null; note: string | null; at: string; by: string | null }[]
  tasks: { id: string; title: string; dueAt: string; doneAt: string | null }[]
  forms: { id: string; formId: string; createdAt: string; title: { titleEn: string; titleAr: string } | null }[]
}
const ORGS = ['SCHOOL', 'COMPANY', 'PARTNER', 'SPONSOR', 'CUSTOMER']
/** a system note written «English · عربي» shows in the screen's language */
const biNote = (n: string) => { const m = n.match(/^(.*?) · ([^·]*[؀-ۿ][^·]*)$/s); return m ? L(m[1], m[2]) : n }
type Sheet = null | 'CALL' | 'WHATSAPP' | 'NOTE' | 'NOT_NOW' | 'LOST' | 'TASK'
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const wa = waHref

export default function CrmContactPage({ params }: { params: Promise<{ id: string }> }) {
  const ar = useI18n().locale === 'ar'
  const { id } = use(params)
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const [sheet, setSheet] = useState<Sheet>(null)
  const { data: c, isLoading, error } = useQuery({ queryKey: ['crm-contact', id], queryFn: () => fetchApi<Contact>(`/api/crm/contacts/${id}`), enabled: ready && can('crm', 'read') })
  const { data: opts } = useQuery({ queryKey: ['crm-options'], queryFn: () => fetchApi<Options>('/api/crm/options'), enabled: ready && can('crm', 'read'), staleTime: 300_000 })
  const act = useMutation({
    mutationFn: (body: object) => fetchApi<Contact>(`/api/crm/contacts/${id}`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: (x) => { qc.setQueryData(['crm-contact', id], x); qc.invalidateQueries({ queryKey: ['crm'] }); setSheet(null); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('crm', 'read')) return <AccessDenied title={L('Customer follow-up', 'متابعة العملاء')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  if (isLoading || !ready) return <div className="p-4"><PageSkeleton variant="list" rows={4} /></div>
  if (error || !c) return <p className="p-6 text-center text-sm text-slate-500">{L('Not found.', 'مش موجود.')}</p>
  const canEdit = can('crm', 'update')
  const stageIdx = STAGES.indexOf(c.stage as never)
  const late = c.step.key === 'LATE_FIRST'

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <Link href="/dashboard/crm" className="inline-flex min-h-10 items-center gap-1 text-sm font-semibold text-slate-500"><ArrowRight className="h-4 w-4 ltr:rotate-180" />{L('All contacts', 'كل العملاء')}</Link>

      {c.familyStop && <p className="rounded-2xl border border-slate-300 bg-slate-100 p-4 font-bold text-slate-900" data-testid="family-stop">{c.familyStop === 'DECEASED' ? L('Do not contact the family. Go back to the manager.', 'ماتتواصلوش مع الأسرة، ارجعوا للمدير.') : L('The family asked for no contact: no offers and no follow-up calls.', 'الأسرة مش عايزة تواصل: من غير عروض ولا مكالمات متابعة.')}</p>}
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-wrap items-start gap-2">
          <span className="text-2xl" aria-hidden>{KIND_TEXT[c.kind]?.[2]}</span>
          <div className="min-w-0 flex-1">
            <h1 className="text-lg font-bold text-slate-900">{c.name}</h1>
            <p className="text-sm text-slate-500">{t3(KIND_TEXT, c.kind)}{c.orgName ? ` · ${c.orgName}` : ''}</p>
          </div>
          <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${HEAT_CLASS[c.heat]}`}>{heatBadge(c.heat)} · {c.score}</span>
        </div>
        <div className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-600">
          {c.phone && <span dir="ltr">📱 {c.phone}</span>}
          {c.email && <span dir="ltr">✉️ {c.email}</span>}
          {c.children?.length ? <span>👧 {c.children.map((x) => x.firstName).filter(Boolean).join('، ')}</span> : null}
          <span>{L('Came from', 'جه من')}: {sourceName(c.firstSource, ar)}{c.lastSource && c.lastSource !== c.firstSource ? `${ar ? ' ← ' : ' → '}${sourceName(c.lastSource, ar)}` : ''}{c.campaign ? ` · 📣 ${c.campaign}` : ''}</span>
          {c.status !== 'OPEN' && <span className="rounded bg-slate-100 px-1.5">{t3(STATUS_TEXT, c.status)}{c.status === 'NOT_NOW' && c.notNowUntil ? ` — ${fmtWhen(c.notNowUntil)}` : ''}{c.status === 'LOST' && c.lostReason ? ` — ${t3(LOST_TEXT, c.lostReason)}` : ''}</span>}
          {c.guardianId && <Link href="/dashboard/family-accounts" className="font-semibold text-indigo-600">{L('Has a family account', 'عنده حساب عيلة')}</Link>}
        </div>
        {c.phone && (
          <div className="flex gap-2">
            <a href={`tel:${c.phone}`} onClick={() => canEdit && setTimeout(() => setSheet('CALL'), 400)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-indigo-600 font-semibold text-white"><Phone className="h-4 w-4" />{L('Call', 'اتصال')}</a>
            <a href={wa(c.phone)} target="_blank" rel="noreferrer" onClick={() => canEdit && setTimeout(() => setSheet('WHATSAPP'), 400)} className="inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-emerald-600 font-semibold text-white"><MessageCircle className="h-4 w-4" />{L('WhatsApp', 'واتساب')}</a>
          </div>
        )}
      </section>

      {c.step.key !== 'NONE' && (
        <section className={`flex items-start gap-2 rounded-2xl border p-4 ${late ? 'border-rose-200 bg-rose-50 text-rose-900' : c.step.urgent ? 'border-amber-200 bg-amber-50 text-amber-900' : 'border-indigo-100 bg-indigo-50 text-indigo-900'}`}>
          <Clock className="mt-0.5 h-5 w-5 shrink-0" />
          <div><p className="text-xs font-semibold opacity-75">{L('Next step', 'الخطوة الجاية')}</p><p className="font-bold">{L(c.step.en, c.step.ar)}</p>{c.step.dueAt && <p className="text-xs opacity-80">{L('By', 'قبل')} {fmtWhen(c.step.dueAt)}</p>}</div>
        </section>
      )}

      {!ORGS.includes(c.kind) && <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-700">{L('The journey', 'الرحلة')}</h2>
        <ol className="flex gap-1 overflow-x-auto pb-1">
          {STAGES.map((s, i) => (
            <li key={s} className={`min-w-[5.5rem] flex-1 rounded-xl px-2 py-2 text-center text-xs ${i < stageIdx ? 'bg-emerald-50 text-emerald-700' : i === stageIdx ? 'bg-indigo-600 font-bold text-white' : 'bg-slate-50 text-slate-400'}`}>{stageText(s)}</li>
          ))}
        </ol>
        <p className="text-xs text-slate-500">{L('It moves by itself from what really happens (forms, gift course, test, booking, payment, sessions).', 'بتتحرك لوحدها من اللي بيحصل فعلاً (فورم، كورس هدية، اختبار، حجز، دفع، حصص).')}</p>
      </section>}

      {c.waits.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4" data-testid="crm-waits">
          <h2 className="text-sm font-bold text-slate-700">{L('In the waiting list', 'في قايمة الانتظار')}</h2>
          {c.waits.map((w) => (
            <Link key={w.id} href={`/dashboard/waiting-list?queue=${encodeURIComponent(w.queue)}`} className="flex min-h-11 items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 py-2 text-sm hover:bg-slate-50">
              <span className="min-w-0"><b>{w.child}</b> · {w.course} · {w.branch}</span><span className="shrink-0 text-xs text-slate-500">{L('since', 'من')} {fmtWhen(w.since)}</span>
            </Link>
          ))}
        </section>
      )}

      {canEdit && (
        <section className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <Btn onClick={() => setSheet('NOTE')}>🗒️ {L('Note', 'ملاحظة')}</Btn>
          <Btn onClick={() => setSheet('TASK')}>✅ {L('Task', 'مهمة')}</Btn>
          {c.status === 'OPEN' ? <>
            <Btn onClick={() => setSheet('NOT_NOW')}>⏸️ {L('Not now', 'مش دلوقتي')}</Btn>
            <Btn onClick={() => setSheet('LOST')}>✖️ {L('Not interested', 'مش مهتم')}</Btn>
          </> : <Btn onClick={() => act.mutate({ type: 'REOPEN' })}>↩️ {L('Open again', 'افتحه تاني')}</Btn>}
        </section>
      )}

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-700">{L('Given to', 'متوزّع على')}</h2>
        {canEdit ? (
          <select aria-label={L('Given to', 'متوزّع على')} className={inp} value={c.ownerId ?? ''} onChange={(e) => act.mutate({ type: 'ASSIGN', userId: e.target.value || null })}>
            <option value="">{L('— Nobody —', '— محدش —')}</option>
            {opts?.people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        ) : <p className="text-sm">{c.owner?.displayName ?? '—'}</p>}
      </section>

      {ORGS.includes(c.kind) && <BodyPanels contactId={c.id} partnerId={c.partnerId} canEdit={canEdit} canPartner={can('partners', 'create')} onChanged={() => qc.invalidateQueries({ queryKey: ['crm-contact', id] })} />}

      {c.tasks.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-700">{L('Tasks', 'المهام')}</h2>
          {c.tasks.map((t) => (
            <button key={t.id} type="button" disabled={!!t.doneAt || !canEdit} onClick={() => act.mutate({ type: 'TASK_DONE', taskId: t.id })} className="flex min-h-11 w-full items-center gap-2 rounded-xl px-2 text-start text-sm hover:bg-slate-50">
              {t.doneAt ? <CheckCircle2 className="h-5 w-5 text-emerald-600" /> : <Circle className="h-5 w-5 text-slate-300" />}
              <span className={`flex-1 ${t.doneAt ? 'text-slate-400 line-through' : 'text-slate-800'}`}>{biNote(t.title)}</span>
              <span className={`text-xs ${!t.doneAt && new Date(t.dueAt) < new Date() ? 'font-semibold text-rose-600' : 'text-slate-500'}`}>{fmtWhen(t.dueAt)}</span>
            </button>
          ))}
        </section>
      )}

      {c.forms.length > 0 && (
        <section className="space-y-1 rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-sm font-bold text-slate-700">{L('Forms sent', 'الفورمات اللي بعتها')}</h2>
          {c.forms.map((f) => <Link key={f.id} href={`/dashboard/forms/${f.formId}?tab=answers`} className="flex min-h-10 items-center justify-between rounded-xl px-2 text-sm hover:bg-slate-50"><span className="font-medium text-indigo-700">{f.title ? L(f.title.titleEn || f.title.titleAr, f.title.titleAr || f.title.titleEn) : '—'}</span><span className="text-xs text-slate-500">{fmtWhen(f.createdAt)}</span></Link>)}
        </section>
      )}

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-sm font-bold text-slate-700">{L('What happened', 'اللي حصل')}</h2>
        {!c.events.length ? <p className="text-sm text-slate-400">{L('Nothing yet.', 'لسه مفيش.')}</p> : (
          <ol className="space-y-3 border-s-2 border-slate-100 ps-3">
            {c.events.map((e) => (
              <li key={e.id} className="text-sm">
                <p className="font-semibold text-slate-800">{EVENT_TEXT[e.kind]?.[2] ?? '•'} {t3(EVENT_TEXT, e.kind)}{e.outcome ? <span className="font-normal text-slate-500"> — {OUTCOME_TEXT[e.outcome] ? t3(OUTCOME_TEXT, e.outcome) : t3(LOST_TEXT, e.outcome)}</span> : null}</p>
                {e.note && <p className="whitespace-pre-line text-slate-600">{biNote(e.note)}</p>}
                <p className="text-xs text-slate-400">{fmtWhen(e.at)}{e.by ? ` · ${e.by}` : ''}</p>
              </li>
            ))}
          </ol>
        )}
      </section>

      <ActionSheet sheet={sheet} onClose={() => setSheet(null)} pending={act.isPending} onSave={(b) => act.mutate(b)} people={opts?.people ?? []} />
    </div>
  )
}

function Btn({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return <button type="button" onClick={onClick} className="min-h-11 rounded-xl border border-slate-200 bg-white px-2 text-sm font-semibold text-slate-700 active:scale-[0.98]">{children}</button>
}

function ActionSheet({ sheet, onClose, onSave, pending, people }: { sheet: Sheet; onClose: () => void; onSave: (b: object) => void; pending: boolean; people: Options['people'] }) {
  const [note, setNote] = useState('')
  const [outcome, setOutcome] = useState('')
  const [day, setDay] = useState('')
  const [reason, setReason] = useState('')
  const [title, setTitle] = useState('')
  const [who, setWho] = useState('')
  const close = () => { setNote(''); setOutcome(''); setDay(''); setReason(''); setTitle(''); setWho(''); onClose() }
  const titles: Record<string, [string, string]> = { CALL: ['How did the call go?', 'المكالمة كانت إزاي؟'], WHATSAPP: ['What happened on WhatsApp?', 'حصل إيه على الواتساب؟'], NOTE: ['Add a note', 'ضيف ملاحظة'], NOT_NOW: ['Not now — until when?', 'مش دلوقتي — لحد إمتى؟'], LOST: ['Why not interested?', 'ليه مش مهتم؟'], TASK: ['New task', 'مهمة جديدة'] }
  if (!sheet) return null
  const send = () => {
    if (sheet === 'CALL' || sheet === 'WHATSAPP' || sheet === 'NOTE') onSave({ type: 'ACTIVITY', channel: sheet, outcome: outcome || null, note: note || null })
    else if (sheet === 'NOT_NOW') onSave({ type: 'NOT_NOW', until: new Date(`${day}T08:00:00Z`).toISOString(), note: note || null })
    else if (sheet === 'LOST') onSave({ type: 'LOST', reason, note: note || null })
    else onSave({ type: 'TASK', title, dueAt: new Date(`${day}T08:00:00Z`).toISOString(), assignedToId: who || null })
  }
  const ok = sheet === 'NOT_NOW' ? !!day : sheet === 'LOST' ? !!reason : sheet === 'TASK' ? title.trim().length >= 2 && !!day : sheet === 'NOTE' ? note.trim().length > 0 : !!outcome
  return (
    <BottomSheet open onClose={close} title={L(titles[sheet][0], titles[sheet][1])}>
      <div className="space-y-3" onKeyDown={(e) => e.stopPropagation()}>
        {(sheet === 'CALL' || sheet === 'WHATSAPP') && (
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(OUTCOME_TEXT).map((k) => <button key={k} type="button" aria-pressed={outcome === k} onClick={() => setOutcome(k)} className={`min-h-11 rounded-xl border text-sm font-semibold ${outcome === k ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 text-slate-700'}`}>{t3(OUTCOME_TEXT, k)}</button>)}
          </div>
        )}
        {sheet === 'LOST' && (
          <div className="grid grid-cols-2 gap-2">
            {Object.keys(LOST_TEXT).map((k) => <button key={k} type="button" aria-pressed={reason === k} onClick={() => setReason(k)} className={`min-h-11 rounded-xl border px-2 text-sm font-semibold ${reason === k ? 'border-rose-600 bg-rose-600 text-white' : 'border-slate-200 text-slate-700'}`}>{t3(LOST_TEXT, k)}</button>)}
          </div>
        )}
        {sheet === 'TASK' && <>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('What to do', 'المطلوب')}<input className={inp} value={title} onChange={(e) => setTitle(e.target.value)} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('For', 'لمين')}
            <select className={inp} value={who} onChange={(e) => setWho(e.target.value)}><option value="">{L('The person it is given to', 'اللي متوزّع عليه')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          </label>
        </>}
        {(sheet === 'NOT_NOW' || sheet === 'TASK') && <label className="block space-y-1 text-sm font-medium text-slate-700">{sheet === 'NOT_NOW' ? L('Call again on', 'نكلّمه تاني يوم') : L('By', 'قبل يوم')}<input type="date" min={cairoToday()} className={inp} value={day} onChange={(e) => setDay(e.target.value)} /></label>}
        {sheet !== 'TASK' && <label className="block space-y-1 text-sm font-medium text-slate-700">{L('Note (optional)', 'ملاحظة (اختياري)')}<textarea className="min-h-20 w-full rounded-xl border border-slate-200 p-3 text-sm" value={note} onChange={(e) => setNote(e.target.value)} /></label>}
        <button type="button" disabled={!ok || pending} onClick={send} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>
      </div>
    </BottomSheet>
  )
}
