'use client'

/**
 * Tasks development batch 2 (owner 3/12) — inside a task: steps (S152), proof + «the manager checks it» (S153),
 * what it is about (S154), «this one after that one» (S158), «postpone it» with a reason (S173).
 */
import { useState } from 'react'
import Link from 'next/link'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { Check, Plus } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { TaskThread } from './TaskThread'

export interface DetailTask {
  id: string; title: string; status: string; mine: boolean; assigneeId: string; assignee?: string; createdById?: string; createdBy?: string
  steps?: { id: string; text: string; done: boolean }[]; proof?: string | null; needsCheck?: boolean; waitingCheck?: boolean; checked?: boolean
  dependsOn?: { id: string; title: string; done: boolean } | null; blocked?: boolean; linkType?: string | null; linkId?: string | null
  snoozedUntil?: string | null; snoozeReason?: string | null; autoKind?: string | null
}
const LINK: Record<string, (id: string) => string> = { STUDENT: (id) => `/dashboard/students/${id}`, GROUP: (id) => `/dashboard/groups?group=${id}`, INVOICE: (id) => `/dashboard/fees?invoice=${id}`, FAMILY: () => '/dashboard/family-accounts', MEETING: () => '/dashboard/work?tab=meetings' }
const LINK_NAME: Record<string, [string, string]> = { STUDENT: ['the student', 'الطالب'], GROUP: ['the group', 'الجروب'], INVOICE: ['the invoice', 'الفاتورة'], FAMILY: ['the family', 'العيلة'], MEETING: ['the meeting', 'الاجتماع'] }

export function TaskDetails({ t, giver, others }: { t: DetailTask; giver: boolean; others: { id: string; title: string }[] }) {
  const qc = useQueryClient()
  const [step, setStep] = useState('')
  const [proof, setProof] = useState(t.proof ?? '')
  const [snooze, setSnooze] = useState<{ until: string; reason: string } | null>(null)
  const [note, setNote] = useState('')
  const send = useMutation({
    mutationFn: (details: Record<string, unknown>) => fetchApi(`/api/work/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ details }) }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['work'] }),
    onError: (e: Error) => notify.error(e.message),
  })
  const steps = t.steps ?? []
  const people = useQuery({ queryKey: ['work', 'MINE', ''], queryFn: () => fetchApi<{ people: { id: string; name: string }[]; me?: string }>('/api/work/tasks?scope=MINE'), staleTime: 60_000 })
  // final test 12/12 (WK16): anyone may mention the task's giver and doer (the server allows them); never oneself
  const mentionable = [...(people.data?.people ?? []), { id: t.assigneeId, name: t.assignee ?? '' }, { id: t.createdById ?? '', name: t.createdBy ?? '' }]
    .filter((p, i, all) => p.id && p.name && p.name !== '—' && p.id !== people.data?.me && all.findIndex((x) => x.id === p.id) === i)
  const box = 'h-10 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs'
  return (
    <div className="mt-2 space-y-2 border-t border-slate-100 pt-2 text-xs">
      {t.blocked && t.dependsOn && <p className="rounded-lg bg-amber-50 p-2 text-amber-800">⏳ {L('Waits for', 'مستنية')} «{t.dependsOn.title}»</p>}
      {t.waitingCheck && <p className="rounded-lg bg-sky-50 p-2 text-sky-800">🔎 {L('Done — waiting for the manager to check', 'خلصت — مستنية تأكيد المدير')}</p>}
      {t.checked && <p className="text-emerald-700">✔ {L('Checked by the manager', 'المدير أكدها')}</p>}
      {t.snoozedUntil && <p className="text-slate-500">💤 {L('Postponed to', 'متأجلة لـ')} {t.snoozedUntil}{t.snoozeReason ? ` — ${t.snoozeReason}` : ''}</p>}
      {t.linkType && t.linkId && LINK[t.linkType] && <Link href={LINK[t.linkType](t.linkId)} className="inline-flex min-h-8 items-center rounded-full bg-indigo-50 px-2.5 font-semibold text-indigo-700">{L('Open', 'افتح')} {L(LINK_NAME[t.linkType][0], LINK_NAME[t.linkType][1])} ←</Link>}

      {/* S152 steps */}
      <div className="space-y-1">
        {steps.map((s) => (
          <button disabled={send.isPending} key={s.id} type="button" onClick={() => send.mutate({ stepToggle: s.id })} className="flex min-h-9 w-full items-center gap-2 rounded-lg px-1 text-start hover:bg-slate-50">
            <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${s.done ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300'}`}>{s.done && <Check className="h-3.5 w-3.5" />}</span>
            <span className={s.done ? 'text-slate-400 line-through' : 'text-slate-700'}>{s.text}</span>
          </button>
        ))}
        {(giver || t.mine) && t.status !== 'DONE' && (
          <div className="flex gap-1.5">
            <input className={box} placeholder={L('Add a step…', 'ضيف خطوة…')} value={step} onChange={(e) => setStep(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && step.trim()) { send.mutate({ steps: [...steps, { text: step.trim() }] }); setStep('') } }} />
            <button type="button" disabled={!step.trim()} onClick={() => { send.mutate({ steps: [...steps, { text: step.trim() }] }); setStep('') }} className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-200 disabled:opacity-40" aria-label={L('Add', 'ضيف')}><Plus className="h-4 w-4" /></button>
          </div>
        )}
      </div>

      {/* S153 proof (the person doing it) + check (the giver) */}
      {t.mine && t.status !== 'DONE' && t.needsCheck && (
        <div className="flex gap-1.5">
          <input className={box} placeholder={L('What you did / a link to a photo (the manager reads it)', 'عملت إيه / لينك صورة (المدير هيقراها)')} value={proof} onChange={(e) => setProof(e.target.value)} />
          <button disabled={send.isPending} type="button" onClick={() => send.mutate({ proof })} className="h-10 rounded-md border border-slate-200 px-2">{L('Save', 'حفظ')}</button>
        </div>
      )}
      {t.proof && !t.mine && <p className="rounded-lg bg-slate-50 p-2 text-slate-600">📎 {t.proof}</p>}
      {giver && t.waitingCheck && (
        <div className="flex flex-wrap gap-1.5">
          <button disabled={send.isPending} type="button" onClick={() => send.mutate({ check: { ok: true } })} className="min-h-9 rounded-full bg-emerald-600 px-3 font-semibold text-white">{L('It is done ✔', 'اتعملت ✔')}</button>
          <input className={box} placeholder={L('Why not (it goes back)', 'ليه لأ (هترجعله)')} value={note} onChange={(e) => setNote(e.target.value)} />
          <button disabled={send.isPending} type="button" onClick={() => send.mutate({ check: { ok: false, note } })} className="min-h-9 rounded-full border border-rose-200 px-3 font-semibold text-rose-700">{L('Send it back', 'رجّعها')}</button>
        </div>
      )}

      {/* S158 + S153 settings (the giver) */}
      {giver && !t.autoKind && t.status !== 'DONE' && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-1.5"><input type="checkbox" className="h-4 w-4" checked={!!t.needsCheck} onChange={(e) => send.mutate({ needsCheck: e.target.checked })} />{L('I check it when done', 'أنا أأكدها لما تخلص')}</label>
          {others.length > 0 && (
            <select className={box} value={t.dependsOn?.id ?? ''} onChange={(e) => send.mutate({ dependsOnId: e.target.value || null })}>
              <option value="">{L('Waits for: nothing', 'مستنية: ولا حاجة')}</option>
              {others.filter((o) => o.id !== t.id).map((o) => <option key={o.id} value={o.id}>{L('Waits for', 'مستنية')}: {o.title}</option>)}
            </select>
          )}
        </div>
      )}

      {/* S166 comments + @mentions + what happened */}
      <TaskThread taskId={t.id} people={mentionable} />

      {/* S173 postpone with a reason */}
      {(t.mine || giver) && t.status !== 'DONE' && (snooze ? (
        <div className="flex flex-wrap gap-1.5">
          <input type="date" className="h-10 rounded-md border border-slate-200 px-2" min={cairoToday()} value={snooze.until} onChange={(e) => setSnooze({ ...snooze, until: e.target.value })} />
          <input className={box} placeholder={L('Why? (e.g. the family does not answer)', 'ليه؟ (مثلاً العيلة مش بترد)')} value={snooze.reason} onChange={(e) => setSnooze({ ...snooze, reason: e.target.value })} />
          <button disabled={send.isPending} type="button" onClick={() => send.mutate({ snooze }, { onSuccess: () => setSnooze(null) })} className="h-10 rounded-md bg-slate-800 px-3 font-semibold text-white">{L('Postpone', 'أجّل')}</button>
        </div>
      ) : (
        <div className="flex gap-2">
          <button type="button" onClick={() => setSnooze({ until: '', reason: '' })} className="min-h-8 rounded-full border border-slate-200 px-2.5">💤 {L('Postpone it', 'أجّلها')}</button>
          {t.snoozedUntil && <button disabled={send.isPending} type="button" onClick={() => send.mutate({ snooze: null })} className="min-h-8 rounded-full border border-slate-200 px-2.5">{L('Bring it back now', 'رجّعها دلوقتي')}</button>}
        </div>
      ))}
    </div>
  )
}
