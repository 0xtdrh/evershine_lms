'use client'

/** Events batch 5 — volunteers (our older students, S1198) and what went wrong on the day (S1286). */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { HandHeart, Loader2, Plus, ShieldAlert } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { ask, askText } from '@/components/ui/confirm-dialog'
import { StatusPill } from '@/components/ui/status-pill'
import { INCIDENT_TEXT } from '../labels'

interface Vol { id: string; name: string; task: string | null; status: 'ASKED' | 'YES' | 'NO'; came: boolean; hours: number | null; certificateId: string | null }
interface Inc { id: string; kind: string; child: string | null; text: string; action: string | null; familyTold: boolean; closedAt: string | null; at: string; by: string }
interface Crew { volunteers: Vol[]; incidents: Inc[] }
interface Found { id: string; name: string; number: string; age: number }

const card = 'space-y-2 rounded-2xl border border-slate-200 bg-white p-4'

export function CrewPanel({ id, live, started, boss, kids }: { id: string; live: boolean; started: boolean; /** may close an incident */ boss: boolean; kids: { id: string; name: string }[] }) {
  const qc = useQueryClient()
  const key = ['event-crew', id]
  const { data } = useQuery({ queryKey: key, queryFn: () => fetchApi<Crew>(`/api/events/${id}/crew`) })
  const [find, setFind] = useState(false)
  const [write, setWrite] = useState(false)
  const run = useMutation({
    mutationFn: (body: Record<string, unknown>) => fetchApi(`/api/events/${id}/crew`, { method: 'POST', body: JSON.stringify(body) }),
    onSuccess: () => { setFind(false); setWrite(false); qc.invalidateQueries({ queryKey: key }); notify.success(L('Saved', 'اتحفظ')) }, onError: (e: Error) => notify.error(e.message),
  })
  if (!data) return <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> {L('Loading…', 'بيحمّل…')}</p>
  return (
    <div className="space-y-3">
      <section className={card}>
        <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-1 text-sm font-semibold text-slate-900"><ShieldAlert className="h-4 w-4" /> {L('Incidents', 'الحوادث')}</h3>{live && <Button size="sm" variant="outline" onClick={() => setWrite(true)}><Plus className="me-1 h-4 w-4" /> {L('Something happened', 'حصلت حاجة')}</Button>}</div>
        {!data.incidents.length && <p className="text-sm text-slate-500">{L('Nothing happened, thank God.', 'الحمد لله، مفيش حاجة حصلت.')}</p>}
        {data.incidents.map((x) => (
          <div key={x.id} className={`rounded-xl p-3 text-sm ${x.closedAt ? 'bg-slate-50' : 'bg-rose-50'}`}>
            <p className="flex flex-wrap items-center justify-between gap-2"><b>{INCIDENT_TEXT()[x.kind]}{x.child ? ` · ${x.child}` : ''}</b><StatusPill status={x.closedAt ? 'DONE' : 'PENDING'}>{x.closedAt ? L('Closed', 'اتقفلت') : L('Open', 'مفتوحة')}</StatusPill></p>
            <p className="whitespace-pre-line text-slate-800">{x.text}</p>
            {x.action && <p className="text-xs text-slate-600">{L('What we did', 'عملنا إيه')}: {x.action}</p>}
            <p className="text-xs text-slate-500">{x.by} · {new Date(x.at).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}{x.familyTold ? ` · ${L('the family was told', 'العيلة اتبلّغت')}` : ''}</p>
            {!x.closedAt && boss && <Button size="sm" variant="outline" className="mt-1" onClick={async () => { const action = await askText(L('What did we do about it?', 'عملنا فيها إيه؟'), { value: x.action ?? '' }); if (action && action.trim().length >= 3) run.mutate({ do: 'closeIncident', id: x.id, action }) }}>{L('Close it', 'اقفلها')}</Button>}
          </div>
        ))}
      </section>

      <section className={card}>
        <div className="flex items-center justify-between gap-2"><h3 className="flex items-center gap-1 text-sm font-semibold text-slate-900"><HandHeart className="h-4 w-4" /> {L('Volunteers from our students', 'متطوعين من طلابنا')}</h3>{live && <Button size="sm" variant="outline" onClick={() => setFind(true)}><Plus className="me-1 h-4 w-4" /> {L('Ask a student', 'اطلب من طالب')}</Button>}</div>
        {!data.volunteers.length && <p className="text-sm text-slate-500">{L('An older student helps the instructor and gets his hours, a stamp and a certificate. The family answers first.', 'طالب كبير يساعد المدرّب، وياخد ساعاته وختم وشهادة. والعيلة بتوافق الأول.')}</p>}
        {data.volunteers.map((v) => (
          <div key={v.id} className="flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">
            <span className="min-w-0"><b>{v.name}</b>{v.task ? ` · ${v.task}` : ''}{v.certificateId ? ' · 📜' : ''}{v.hours !== null ? ` · ${L(`${v.hours} h`, `${v.hours} ساعة`)}` : ''}</span>
            <span className="flex flex-wrap items-center gap-2">
              <StatusPill status={v.status === 'YES' ? 'CONFIRMED' : v.status === 'NO' ? 'CANCELLED' : 'PENDING'}>{v.status === 'YES' ? L('The family agreed', 'العيلة وافقت') : v.status === 'NO' ? L('Cannot come', 'مش هيقدر') : L('Waiting for the family', 'مستنيين العيلة')}</StatusPill>
              {live && v.status === 'ASKED' && <button type="button" className="min-h-9 px-1 text-xs font-semibold text-indigo-700" onClick={async () => { if (await ask(L('Did the family agree by phone?', 'العيلة وافقت بالتليفون؟'))) run.mutate({ do: 'set', id: v.id, status: 'YES' }) }}>{L('Agreed by phone', 'وافقت بالتليفون')}</button>}
              {live && started && v.status === 'YES' && <label className="flex min-h-9 items-center gap-1 text-xs"><input type="checkbox" className="h-4 w-4" checked={v.came} onChange={(e) => run.mutate({ do: 'set', id: v.id, came: e.target.checked })} /> {L('Came', 'حضر')}</label>}
              {live && v.came && <button type="button" className="min-h-9 px-1 text-xs text-indigo-700" onClick={async () => { const n = await askText(L('How many hours did he help?', 'ساعد كام ساعة؟')); if (n && Number(n) >= 0) run.mutate({ do: 'set', id: v.id, hours: Number(n) }) }}>{L('Hours', 'الساعات')}</button>}
              {live && !v.came && <button type="button" className="min-h-9 px-1 text-xs text-rose-700" onClick={() => run.mutate({ do: 'set', id: v.id, remove: true })}>{L('Remove', 'شيل')}</button>}
            </span>
          </div>
        ))}
      </section>
      {find && <AskDialog id={id} busy={run.isPending} onClose={() => setFind(false)} onAsk={(studentId, task) => run.mutate({ do: 'ask', studentId, task: task || null })} />}
      {write && <IncidentDialog kids={kids} busy={run.isPending} onClose={() => setWrite(false)} onSave={(x) => run.mutate({ do: 'incident', ...x })} />}
    </div>
  )
}

function AskDialog({ id, busy, onClose, onAsk }: { id: string; busy: boolean; onClose: () => void; onAsk: (studentId: string, task: string) => void }) {
  const [q, setQ] = useState('')
  const [task, setTask] = useState('')
  const { data, isFetching } = useQuery({ queryKey: ['event-crew-find', id, q], queryFn: () => fetchApi<Found[]>(`/api/events/${id}/crew?q=${encodeURIComponent(q)}`), enabled: q.trim().length > 1 })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{L('Ask a student to help', 'اطلب من طالب يساعد')}</DialogTitle></DialogHeader>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('His name or number', 'اسمه أو رقمه')} />
        <Input value={task} maxLength={120} onChange={(e) => setTask(e.target.value)} placeholder={L('What will he do? (optional)', 'هيعمل إيه؟ (اختياري)')} />
        {isFetching && <p className="text-xs text-slate-500">{L('Searching…', 'بيدوّر…')}</p>}
        {q.trim().length > 1 && !isFetching && !data?.length && <p className="text-sm text-slate-500">{L('Nobody old enough with this name.', 'مفيش حد بالاسم ده سنه مناسب.')}</p>}
        <div className="space-y-1">{(data ?? []).map((s) => <button key={s.id} type="button" disabled={busy} onClick={() => onAsk(s.id, task)} className="flex min-h-11 w-full items-center justify-between rounded-xl border border-slate-200 px-3 text-start text-sm hover:border-indigo-300"><span>{s.name}</span><span className="text-xs text-slate-500">{L(`${s.age} years`, `${s.age} سنة`)}</span></button>)}</div>
        <p className="text-xs text-slate-500">{L('The family gets the request in its account and answers.', 'الطلب بيوصل للعيلة في حسابها وهي اللي بترد.')}</p>
      </DialogContent>
    </Dialog>
  )
}

function IncidentDialog({ kids, busy, onClose, onSave }: { kids: { id: string; name: string }[]; busy: boolean; onClose: () => void; onSave: (x: Record<string, unknown>) => void }) {
  const [v, setV] = useState({ kind: 'INJURY', attendeeId: '', text: '', action: '', tellFamily: true })
  return (
    <Dialog open onOpenChange={(o) => !o && onClose()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader><DialogTitle>{L('What happened?', 'حصل إيه؟')}</DialogTitle></DialogHeader>
        <div className="grid grid-cols-2 gap-1.5">{Object.entries(INCIDENT_TEXT()).map(([k, t]) => <button key={k} type="button" aria-pressed={v.kind === k} onClick={() => setV({ ...v, kind: k })} className={`min-h-11 rounded-xl border px-2 text-sm ${v.kind === k ? 'border-rose-400 bg-rose-50 font-semibold text-rose-900' : 'border-slate-200 bg-white'}`}>{t}</button>)}</div>
        <select className="h-11 w-full rounded-lg border border-slate-200 bg-white px-2 text-sm" aria-label={L('Which child', 'أنهي طفل')} value={v.attendeeId} onChange={(e) => setV({ ...v, attendeeId: e.target.value })}><option value="">{L('Not about one child', 'مش بخصوص طفل معين')}</option>{kids.map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}</select>
        <Textarea rows={3} value={v.text} maxLength={1000} onChange={(e) => setV({ ...v, text: e.target.value })} placeholder={L('In two lines', 'في سطرين')} />
        <Input value={v.action} maxLength={1000} onChange={(e) => setV({ ...v, action: e.target.value })} placeholder={L('What did you do? (optional)', 'عملتوا إيه؟ (اختياري)')} />
        {v.attendeeId && <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-0.5 h-5 w-5 shrink-0" checked={v.tellFamily} onChange={(e) => setV({ ...v, tellFamily: e.target.checked })} /> {L('Tell the family now (it reads these words)', 'بلّغ العيلة دلوقتي (هتقرا الكلام ده نفسه)')}</label>}
        <p className="text-xs text-slate-500">{L('The managers are told at once.', 'المسؤولين بيتبلّغوا فورًا.')}</p>
        <div className="flex justify-end"><Button disabled={busy || v.text.trim().length < 5} onClick={() => onSave({ ...v, attendeeId: v.attendeeId || null, action: v.action || null, tellFamily: !!v.attendeeId && v.tellFamily })}>{L('Save', 'احفظ')}</Button></div>
      </DialogContent>
    </Dialog>
  )
}
