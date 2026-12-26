'use client'

/** S163 (owner 3/12): meetings — who came, the notes, each decision becomes a task with a person and a date; the next
 *  meeting starts by checking what was done from the one before. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { shortDay } from '@/lib/dates/session-day'
import { arCount } from '@/lib/i18n/plural'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Plus, Trash2 } from 'lucide-react'
import { CloseMeeting, MeetingSheet, WeeklyBar, type SheetData } from '@/components/weekly/MeetingSheet'

interface Row { id: string; title: string; date: string; meetAt: string | null; state: string | null; attendees: number; decisions: number; open: number }
interface Decision { id: string; title: string; status: string; dueDate: string | null; assignee: string }
interface Meeting { id: string; title: string; date: string; state: string | null; canClose: boolean; sheet: SheetData | null; notes: string | null; by: string; attendees: { id: string; name: string }[]; decisions: Decision[]; previous: { id: string; title: string; date: string; decisions: Decision[] } | null }
type Form = { title: string; date: string; attendeeIds: string[]; notes: string; previousId: string | null; decisions: { title: string; assigneeId: string; dueDate: string }[] }

const when = (d: string) => shortDay(d, L('en', 'ar') === 'ar')
const PERSON = { one: 'فرد', two: 'فردين', few: 'أفراد' }, DECISION = { one: 'قرار', two: 'قرارين', few: 'قرارات' }
const done = (d: Decision) => (d.status === 'DONE' ? '✅' : d.dueDate && d.dueDate < cairoToday() ? '🔴' : '⏳')

function DecisionList({ list }: { list: Decision[] }) {
  if (!list.length) return <p className="text-xs text-slate-400">—</p>
  return <ul className="space-y-1">{list.map((d) => <li key={d.id} className="flex items-start gap-1.5 text-sm"><span>{done(d)}</span><span className="min-w-0 flex-1">{d.title} <span className="text-xs text-slate-500">— {d.assignee}{d.dueDate ? ` · ${when(d.dueDate)}` : ''}</span></span></li>)}</ul>
}

function MeetingForm({ start, people, onDone }: { start: Form; people: { id: string; name: string }[]; onDone: () => void }) {
  const [f, setF] = useState<Form>(start)
  const save = useMutation({
    mutationFn: () => fetchApi('/api/work/meetings', { method: 'POST', body: JSON.stringify({ ...f, decisions: f.decisions.filter((d) => d.title.trim()).map((d) => ({ ...d, assigneeId: d.assigneeId || null, dueDate: d.dueDate || null })) }) }),
    onSuccess: () => { notify.success(L('Meeting saved — decisions sent as tasks', 'الاجتماع اتحفظ — والقرارات اتبعتت مهام')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const box = 'h-10 rounded-md border border-slate-200 bg-white px-2 text-xs'
  return (
    <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
      <Input className="h-11" placeholder={L('Meeting (e.g. «Branch weekly meeting»)', 'الاجتماع (مثلاً «اجتماع الفرع الأسبوعي»)')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <input type="date" className={`${box} w-full`} value={f.date} onChange={(e) => setF({ ...f, date: e.target.value })} />
      <div className="flex flex-wrap gap-1.5">
        {people.map((p) => { const on = f.attendeeIds.includes(p.id); return <button key={p.id} type="button" onClick={() => setF({ ...f, attendeeIds: on ? f.attendeeIds.filter((x) => x !== p.id) : [...f.attendeeIds, p.id] })} className={`min-h-8 rounded-full border px-2.5 text-xs ${on ? 'border-indigo-500 bg-indigo-50 text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{on ? '✓ ' : ''}{p.name}</button> })}
      </div>
      <textarea className="min-h-[80px] w-full rounded-md border border-slate-200 p-2" placeholder={L('Notes', 'ملاحظات الاجتماع')} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      <p className="text-xs font-semibold text-slate-600">{L('Decisions (each one becomes a task)', 'القرارات (كل قرار بيبقى مهمة)')}</p>
      {f.decisions.map((d, i) => (
        <div key={i} className="space-y-1.5 rounded-xl border border-slate-200 p-2">
          <div className="flex gap-1.5">
            <input className={`${box} min-w-0 flex-1`} placeholder={L('The decision', 'القرار')} value={d.title} onChange={(e) => setF({ ...f, decisions: f.decisions.map((x, n) => (n === i ? { ...x, title: e.target.value } : x)) })} />
            <button type="button" onClick={() => setF({ ...f, decisions: f.decisions.filter((_, n) => n !== i) })} className="flex h-10 w-10 items-center justify-center text-slate-400 hover:text-rose-600" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="flex gap-1.5">
            <select className={`${box} min-w-0 flex-1`} value={d.assigneeId} onChange={(e) => setF({ ...f, decisions: f.decisions.map((x, n) => (n === i ? { ...x, assigneeId: e.target.value } : x)) })}><option value="">{L('Who: me', 'مين: أنا')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <input type="date" className={box} value={d.dueDate} onChange={(e) => setF({ ...f, decisions: f.decisions.map((x, n) => (n === i ? { ...x, dueDate: e.target.value } : x)) })} />
          </div>
        </div>
      ))}
      <Button size="sm" variant="outline" className="gap-1" onClick={() => setF({ ...f, decisions: [...f.decisions, { title: '', assigneeId: '', dueDate: '' }] })}><Plus className="h-4 w-4" />{L('Add a decision', 'ضيف قرار')}</Button>
      <div className="flex gap-2 border-t border-slate-100 pt-2"><Button disabled={f.title.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>{L('Save the meeting', 'احفظ الاجتماع')}</Button><Button variant="ghost" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}

export function Meetings({ canCreate, people }: { canCreate: boolean; people: { id: string; name: string }[] }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['work-meetings'], queryFn: () => fetchApi<Row[]>('/api/work/meetings') })
  const [open, setOpen] = useState<string | null>(null)
  const [form, setForm] = useState<Form | null>(null)
  const meeting = useQuery({ queryKey: ['work-meeting', open], queryFn: () => fetchApi<Meeting>(`/api/work/meetings/${open}`), enabled: !!open })
  const empty: Form = { title: '', date: cairoToday(), attendeeIds: [], notes: '', previousId: null, decisions: [{ title: '', assigneeId: '', dueDate: '' }] }
  const done = () => { setForm(null); qc.invalidateQueries({ queryKey: ['work-meetings'] }); qc.invalidateQueries({ queryKey: ['work'] }) }
  const cancel = useMutation({ mutationFn: (id: string) => fetchApi(`/api/weekly/meetings?id=${id}`, { method: 'DELETE' }), onSuccess: () => { setOpen(null); notify.success(L('Cancelled', 'اتلغى')); done() }, onError: (e: Error) => notify.error(e.message) })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={3} title={false} />
  const m = meeting.data
  return (
    <div className="space-y-2">
      {canCreate && !form && <WeeklyBar people={people} onMade={done} />}
      {canCreate && !form && <Button size="sm" variant="outline" className="min-h-10 gap-1" onClick={() => setForm(empty)}><Plus className="h-4 w-4" />{L('New meeting', 'اجتماع جديد')}</Button>}
      {form && <MeetingForm start={form} people={people} onDone={done} />}
      {!data.length && !form && <p className="py-6 text-center text-sm text-slate-500">{L('No meetings yet.', 'لسه مفيش اجتماعات.')}</p>}
      {data.map((r) => (
        <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <button type="button" onClick={() => setOpen(open === r.id ? null : r.id)} className="block w-full text-start">
            <p className="font-semibold text-slate-900">🗓️ {r.title}{r.state === 'PREPARED' && <span className="ms-1.5 rounded-full bg-indigo-100 px-2 py-0.5 text-[11px] text-indigo-800">{L('sheet ready', 'الورقة جاهزة')}{r.meetAt ? ` · ${r.meetAt}` : ''}</span>}{r.state === 'PLANNED' && <span className="ms-1.5 rounded-full bg-amber-100 px-2 py-0.5 text-[11px] text-amber-900">{L('coming', 'جاي')} · {r.meetAt}</span>}</p>
            <p className="text-[11px] text-slate-500">{when(r.date)}{r.attendees ? ` · ${L(`${r.attendees} people`, arCount(r.attendees, PERSON))}` : ''} {r.state !== 'PLANNED' && <>· {(r.decisions ? L(`${r.decisions} decision(s)`, arCount(r.decisions, DECISION)) : L('no decisions', 'من غير قرارات'))}{r.open ? ` · ${L(`${r.open} still open`, `${r.open} لسه`)}` : ''}</>}</p>
          </button>
          {open === r.id && m && m.id === r.id && (
            <div className="mt-2 space-y-2 border-t border-slate-100 pt-2">
              {m.sheet && <MeetingSheet sheet={m.sheet} previous={m.previous ? <DecisionList list={m.previous.decisions} /> : null} />}
              {m.canClose && <CloseMeeting id={m.id} attendees={m.attendees} people={people} onDone={() => { qc.invalidateQueries({ queryKey: ['work-meeting', m.id] }); done() }} />}
              {m.previous && !m.sheet && <div className="rounded-xl bg-amber-50 p-2"><p className="text-xs font-bold text-amber-900">{L('From the meeting before', 'من الاجتماع اللي قبله')} ({when(m.previous.date)})</p><DecisionList list={m.previous.decisions} /></div>}
              {m.state === 'PLANNED' && <p className="text-sm text-slate-700">{L('The sheet makes itself an hour before. To move it: «Set the next meeting».', 'الورقة هتتجهّز لوحدها قبله بساعة. عشان تغيّره: «حدد ميعاد الاجتماع الجاي».')}</p>}
              <p className="text-xs text-slate-500">{m.state === 'PLANNED' ? L('Invited', 'المدعوين') : L('Came', 'حضر')}: {m.attendees.map((a) => a.name).join('، ') || '—'}</p>
              {m.notes && <p className="whitespace-pre-wrap rounded-lg bg-slate-50 p-2 text-slate-700">{m.notes}</p>}
              {m.state === 'PLANNED' && canCreate && <Button size="sm" variant="outline" className="min-h-11" disabled={cancel.isPending} onClick={async () => { if (await ask(L('Cancel this meeting? Its people are told.', 'نلغي الاجتماع ده؟ اللي فيه هيتبلّغوا.'))) cancel.mutate(m.id) }}>{L('Cancel the meeting', 'الغي الاجتماع')}</Button>}
              {!['PREPARED', 'PLANNED'].includes(m.state ?? '') && <p className="text-xs font-bold text-slate-600">{L('Decisions', 'القرارات')}</p>}
              {!['PREPARED', 'PLANNED'].includes(m.state ?? '') && <DecisionList list={m.decisions} />}
              {canCreate && !m.sheet && m.state !== 'PLANNED' && <Button size="sm" variant="outline" onClick={() => setForm({ ...empty, title: m.title, attendeeIds: m.attendees.map((a) => a.id), previousId: m.id })}>{L('Next meeting of this series', 'الاجتماع الجاي من نفس السلسلة')}</Button>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}
