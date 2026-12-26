'use client'

/** S547: one report — what happened, who knows, every step with who and when, and what a manager can do next. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { shortDay } from '@/lib/dates/session-day'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Textarea } from '@/components/ui/textarea'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill, type Tone } from '@/components/ui/status-pill'
import { KIND_TEXT, SEVERITIES, SEVERITY_TEXT, STATE_TEXT, TOLD_TEXT, closeProblem, type Kind, type Told } from '@/lib/incidents/rules'
import { Check } from 'lucide-react'

export interface Incident {
  id: string; number: string; kind: Kind; severity: 'LIGHT' | 'MEDIUM' | 'SERIOUS'; status: 'OPEN' | 'FOLLOW_UP' | 'CLOSED'; at: string; where: string | null; text: string; witnesses: string | null; action: string | null; thing: string | null
  place: string; partner: boolean; group: string | null; quietFamilies: boolean; by: string; mine: boolean; owner: string | null; ownerId: string | null; followUpAt: string | null; due: boolean
  partnerToldAt: string | null; closedAt: string | null; closeNote: string | null
  students: { id: string; name: string; firstName: string; toldHow: Told | null; toldAt: string | null; toldBy: string | null }[]
  notes: { id: string; kind: string; text: string | null; by: string; at: string; private?: boolean }[]
  can: { act: boolean; note: boolean }
}
export const SEV_TONE: Record<string, Tone> = { LIGHT: 'neutral', MEDIUM: 'wait', SERIOUS: 'bad' }
export const whenText = (at: string, ar: boolean) => `${shortDay(cairoToday(new Date(at)), ar)}${ar ? '،' : ','} ${new Date(at).toLocaleTimeString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}`
const STEP: Record<string, [string, string]> = { REPORTED: ['Reported', 'اتبلّغ'], NOTE: ['Note', 'ملاحظة'], FAMILY_TOLD: ['Family told', 'الأسرة عرفت'], PARTNER_TOLD: ['Partner told', 'الشريك عرف'], FOLLOW_UP: ['Follow-up day', 'ميعاد متابعة'], CLOSED: ['Closed', 'اتقفل'], REOPENED: ['Opened again', 'اتفتح تاني'] }
/** codes inside a step («CALL: …», «2027-01-05: …», «SEVERITY:LIGHT>SERIOUS») in the reader's words */
function stepText(kind: string, text: string | null, ar: boolean): string {
  if (!text) return ''
  const sev = /^SEVERITY:(\w+)>(\w+)$/.exec(text)
  if (sev) { const t = (k: string) => SEVERITY_TEXT[k as 'LIGHT']?.[ar ? 'ar' : 'en'] ?? k; return ar ? `الدرجة من «${t(sev[1])}» لـ «${t(sev[2])}»` : `From “${t(sev[1])}” to “${t(sev[2])}”` }
  const [head, ...rest] = text.split(': '), tail = rest.join(': ')
  if (kind === 'FAMILY_TOLD' && TOLD_TEXT[head as Told]) return `${TOLD_TEXT[head as Told][ar ? 'ar' : 'en']}${tail ? ` — ${tail}` : ''}`
  if (kind === 'FOLLOW_UP') return `${shortDay(head, ar)}${tail ? ` — ${tail}` : ''}`
  return text
}
const box = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'

export function IncidentSheet({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['incidents', 'one', id], queryFn: () => fetchApi<Incident>(`/api/incidents/${id}`), enabled: !!id })
  return (
    <BottomSheet open={!!id} onClose={onClose} title={q.data ? `${KIND_TEXT[q.data.kind].icon} ${L(KIND_TEXT[q.data.kind].en, KIND_TEXT[q.data.kind].ar)}` : L('Incident', 'حادثة')} wide>
      {q.isLoading ? <PageSkeleton variant="list" title={false} /> : !q.data ? <ListEmpty failed title={L('The report did not load', 'البلاغ ماحمّلش')} onRetry={() => q.refetch()} /> : <Body r={q.data} />}
    </BottomSheet>
  )
}

type Panel = 'NOTE' | 'FOLLOW' | 'PARTNER' | 'CLOSE' | 'REOPEN' | `TOLD:${string}` | null
function Body({ r }: { r: Incident }) {
  const ar = useI18n().locale === 'ar'
  const qc = useQueryClient()
  const [panel, setPanel] = useState<Panel>(null)
  const [text, setText] = useState('')
  const [secret, setSecret] = useState(false)
  const [how, setHow] = useState<Told>(r.quietFamilies ? 'CALL' : 'APP')
  const [day, setDay] = useState('')
  const [owner, setOwner] = useState(r.ownerId ?? '')
  const { data: opt } = useQuery({ queryKey: ['crm-options'], queryFn: () => fetchApi<{ people: { id: string; name: string; role: string }[] }>('/api/crm/options'), enabled: r.can.act && panel === 'FOLLOW', staleTime: 300_000 })
  const go = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi<Incident>(`/api/incidents/${r.id}`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); setPanel(null); setText(''); setSecret(false); void qc.invalidateQueries({ queryKey: ['incidents'] }); void qc.invalidateQueries({ queryKey: ['today-tasks'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const open = (p: Panel, start = '') => { setPanel(p); setText(start) }
  const blocked = closeProblem(r), told = panel?.startsWith('TOLD:') ? r.students.find((s) => s.id === panel.slice(5)) : null
  const field = (label: string, hint?: string) => <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{label}</span><Textarea rows={3} dir="auto" autoFocus value={text} onChange={(e) => setText(e.target.value)} />{hint && <span className="block font-normal text-slate-500">{hint}</span>}</label>
  const done = (label: string, body: Record<string, unknown>, off = false) => <div className="flex gap-2"><Button className="h-11 flex-[2]" disabled={off || go.isPending} onClick={() => go.mutate(body)}>{label}</Button><Button variant="outline" className="h-11 flex-1" onClick={() => setPanel(null)}>{L('Cancel', 'إلغاء')}</Button></div>
  return (
    <div className="space-y-3" data-testid="incident-sheet">
      <div className="flex flex-wrap items-center gap-2">
        <StatusPill tone={SEV_TONE[r.severity]}>{L(SEVERITY_TEXT[r.severity].en, SEVERITY_TEXT[r.severity].ar)}</StatusPill>
        <StatusPill tone={r.status === 'CLOSED' ? 'off' : r.status === 'OPEN' ? 'new' : 'wait'}>{L(STATE_TEXT[r.status].en, STATE_TEXT[r.status].ar)}</StatusPill>
        <span className="text-xs text-slate-500" dir="ltr">{r.number}</span>
      </div>
      <p className="text-sm text-slate-500">{whenText(r.at, ar)} · {r.place}{r.group ? ` · ${r.group}` : ''}{r.where ? ` · ${r.where}` : ''}</p>
      <div className="space-y-2 rounded-2xl border border-slate-200 p-3.5 text-sm">
        {r.thing && <p><b>{L('Broken: ', 'اللي اتكسر: ')}</b>{r.thing}</p>}
        <p className="whitespace-pre-wrap text-slate-900" dir="auto">{r.text}</p>
        {r.action && <p className="whitespace-pre-wrap" dir="auto"><b>{L('Done at once: ', 'اتعمل ساعتها: ')}</b>{r.action}</p>}
        {r.witnesses && <p><b>{L('Also saw it: ', 'شافها كمان: ')}</b>{r.witnesses}</p>}
        <p className="text-xs text-slate-500">{L('Reported by:', 'اللي بلّغ:')} {r.by}</p>
      </div>
      {r.followUpAt && r.status !== 'CLOSED' && <p className={`rounded-xl p-2.5 text-sm font-medium ${r.due ? 'bg-rose-50 text-rose-900' : 'bg-indigo-50 text-indigo-900'}`}>{L(`Look again on ${shortDay(r.followUpAt, false)}`, `نبص عليها تاني يوم ${shortDay(r.followUpAt, true)}`)}{r.owner ? ` · ${r.owner}` : ''}</p>}
      {r.students.length > 0 && (
        <div className="rounded-2xl border border-slate-200 p-3.5">
          <p className="mb-1 text-sm font-semibold text-slate-800">{L('Families', 'الأهالي')}</p>
          {r.students.map((s) => (
            <div key={s.id} className="flex min-h-11 items-center justify-between gap-2 text-sm">
              <span className="font-medium">{s.name}</span>
              {s.toldHow ? <span className="inline-flex items-center gap-1 text-xs text-emerald-700"><Check className="h-4 w-4" />{L(TOLD_TEXT[s.toldHow].en, TOLD_TEXT[s.toldHow].ar)}{s.toldBy ? ` · ${s.toldBy}` : ''}</span>
                : r.can.act && r.status !== 'CLOSED' ? <button type="button" onClick={() => open(`TOLD:${s.id}`)} className="min-h-11 rounded-xl border border-amber-300 bg-amber-50 px-3 text-xs font-semibold text-amber-900">{L('Tell the family', 'بلّغ الأهل')}</button>
                  : <StatusPill tone="wait">{L('Not told yet', 'لسه ماعرفوش')}</StatusPill>}
            </div>
          ))}
        </div>
      )}
      {told && (
        <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">
          <p className="text-sm font-semibold">{L(`How did ${told.firstName}’s family know?`, `أهل ${told.firstName} عرفوا إزاي؟`)}</p>
          <div className="grid grid-cols-2 gap-2">{(['APP', 'CALL', 'WHATSAPP', 'IN_PERSON'] as Told[]).filter((t) => t !== 'APP' || !r.quietFamilies).map((t) => <button key={t} type="button" aria-pressed={how === t} onClick={() => setHow(t)} className={`min-h-11 rounded-xl border px-2 text-sm ${how === t ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white'}`}>{L(TOLD_TEXT[t].en, TOLD_TEXT[t].ar)}</button>)}</div>
          {r.quietFamilies && <p className="text-xs text-slate-500">{L('The school talks to these families: no message from the app.', 'المدرسة هي اللي بتكلم الأهالي دي: مفيش رسالة من التطبيق.')}</p>}
          {field(how === 'APP' ? L('The message (about this child only)', 'الرسالة (عن الطفل ده بس)') : L('What was said (optional)', 'اتقال إيه (اختياري)'))}
          {done(how === 'APP' ? L('Send it', 'ابعتها') : L('Save', 'احفظ'), { action: 'TOLD', studentId: told.id, how, text: text || null }, how === 'APP' && text.trim().length < 10)}
        </div>
      )}
      {r.partner && (r.partnerToldAt ? <p className="inline-flex items-center gap-1 text-sm text-emerald-700"><Check className="h-4 w-4" />{L('The partner knows', 'الشريك عرف')}</p> : <p className="text-sm text-amber-800">{L('The partner does not know yet.', 'الشريك لسه ماعرفش.')}</p>)}
      {panel === 'PARTNER' && <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">{field(L('What the partner reads', 'اللي الشريك هيقراه'), L('No child names: the system refuses them.', 'من غير أسماء أطفال: السيستم هيرفضها.'))}{done(L('Tell the partner', 'بلّغ الشريك'), { action: 'PARTNER', text }, text.trim().length < 5)}</div>}
      {panel === 'NOTE' && <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">{field(L('Note', 'ملاحظة'))}{r.can.act && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={secret} onChange={(e) => setSecret(e.target.checked)} />{L('For the management only (the instructor does not see it)', 'للإدارة بس (المدرب مايشوفهاش)')}</label>}{done(L('Add', 'ضيف'), { action: 'NOTE', text, managersOnly: secret }, text.trim().length < 2)}</div>}
      {panel === 'FOLLOW' && (
        <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">
          <div className="grid gap-2 sm:grid-cols-2"><label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Look again on', 'نبص عليها تاني يوم')}</span><DateInput className="h-11" min={cairoToday()} value={day} onChange={(e) => setDay(e.target.value)} /></label>
            <label className="flex flex-col gap-1.5 text-xs font-medium text-slate-600"><span>{L('Who', 'مين')}</span><select className={box} value={owner} onChange={(e) => setOwner(e.target.value)}><option value="">{L('The branch manager', 'مدير الفرع')}</option>{opt?.people.filter((p) => ['SUPER_ADMIN', 'ADMIN', 'BRANCH_MANAGER'].includes(p.role)).map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label></div>
          {field(L('What to do then (optional)', 'هنعمل إيه ساعتها (اختياري)'))}{done(L('Save', 'احفظ'), { action: 'FOLLOW', date: day, ownerId: owner || null, text: text || null }, !day)}
        </div>
      )}
      {panel === 'CLOSE' && <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">{field(L('How did it end?', 'خلصت على إيه؟'))}{done(L('Close it', 'اقفلها'), { action: 'CLOSE', text }, text.trim().length < 3)}</div>}
      {panel === 'REOPEN' && <div className="space-y-2 rounded-2xl bg-slate-50 p-3.5">{field(L('Why open it again?', 'هنفتحها تاني ليه؟'))}{done(L('Open it', 'افتحها'), { action: 'REOPEN', text }, text.trim().length < 3)}</div>}
      {!panel && r.status !== 'CLOSED' && r.can.note && (
        <div className="grid grid-cols-2 gap-2">
          {r.can.act && <Button variant="outline" className="h-11" onClick={() => open('FOLLOW')}>{L('Set a follow-up', 'حدّد متابعة')}</Button>}
          <Button variant="outline" className={`h-11 ${r.can.act ? '' : 'col-span-2'}`} onClick={() => open('NOTE')}>{L('Add a note', 'زوّد ملاحظة')}</Button>
          {r.can.act && r.partner && <Button variant="outline" className="h-11" onClick={() => open('PARTNER')}>{r.partnerToldAt ? L('Tell the partner more', 'بلّغ الشريك تاني') : L('Tell the partner', 'بلّغ الشريك')}</Button>}
          {r.can.act && <select aria-label={L('How bad', 'الدرجة')} className={`${box} ${r.partner ? '' : 'col-span-2'}`} value={r.severity} disabled={go.isPending} onChange={async (e) => { const severity = e.target.value; if (severity !== 'SERIOUS' || (await ask(L('Make it serious? The whole management is told at once.', 'تخليها خطيرة؟ الإدارة كلها هتتبلّغ على طول.')))) go.mutate({ action: 'SEVERITY', severity }) }}>{SEVERITIES.map((s) => <option key={s} value={s}>{L('How bad: ', 'الدرجة: ')}{L(SEVERITY_TEXT[s].en, SEVERITY_TEXT[s].ar)}</option>)}</select>}
          {r.can.act && <Button className="col-span-2 h-11" disabled={!!blocked} onClick={() => open('CLOSE')}>{blocked ? L('Tell the families first, then close', 'بلّغ الأهالي الأول وبعدين اقفل') : L('It is finished: close it', 'خلصت: اقفلها')}</Button>}
        </div>
      )}
      {!panel && r.status === 'CLOSED' && r.can.act && <Button variant="outline" className="h-11 w-full" onClick={() => open('REOPEN')}>{L('Open it again', 'افتحها تاني')}</Button>}
      <div className="rounded-2xl border border-slate-200 p-3.5">
        <p className="mb-2 text-sm font-semibold text-slate-800">{L('Every step', 'كل اللي حصل')}</p>
        <ol className="space-y-2.5 border-s-2 border-slate-200 ps-3">{r.notes.map((n) => <li key={n.id} className="text-sm"><span className="font-medium text-slate-800">{STEP[n.kind] ? L(...STEP[n.kind]) : L('Step', 'خطوة')}{n.private ? ` 🔒 ${L('management only', 'للإدارة بس')}` : ''}</span><span className="block text-xs text-slate-500">{n.by} · {whenText(n.at, ar)}</span>{n.text && <p className="whitespace-pre-wrap text-slate-700" dir="auto">{stepText(n.kind, n.text, ar)}</p>}</li>)}</ol>
      </div>
    </div>
  )
}
