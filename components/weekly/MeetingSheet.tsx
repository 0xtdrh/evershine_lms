'use client'
/** S2773 the meeting in 10 minutes: the sheet in the order it is read out, then «who came + decisions» and it closes. */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Settings2, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { dayName } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { addDays, type Change, type WeeklySettings } from '@/lib/weekly/rules'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'

export interface SheetData { changes: Change[]; risk: { child: string; reasons: { en: string; ar: string }[] }[]; blocked: { name: string; text: string }[] }
const unit = (c: { unit: string }) => (c.unit === 'pct' ? '%' : '')

export const ChangeLine = ({ c }: { c: Change }) => (
  <li className="flex items-center gap-2 text-sm"><span className="min-w-0 flex-1 text-slate-700">{L(c.en, c.ar)}</span>
    <span className="font-bold text-slate-900" dir="ltr">{c.now}{unit(c)}</span><span className={`text-xs font-semibold ${c.good ? 'text-emerald-700' : 'text-rose-700'}`} dir="ltr">{c.diff > 0 ? '+' : ''}{c.diff}{unit(c)}</span></li>
)
const Part = ({ n, title, empty, children }: { n: number; title: string; empty?: string; children?: React.ReactNode }) => (
  <section className="space-y-1.5 rounded-xl border border-slate-200 p-3"><h3 className="text-sm font-bold text-slate-900">{n}. {title}</h3>{empty ? <p className="text-sm text-slate-500">{empty}</p> : children}</section>
)

export function MeetingSheet({ sheet, previous }: { sheet: SheetData; previous: React.ReactNode | null }) {
  return (
    <div className="space-y-2" data-testid="meeting-sheet">
      <Part n={1} title={L('Did we do what we decided?', 'قرارات المرة اللي فاتت اتعملت؟')} empty={previous ? undefined : L('This is the first meeting.', 'ده أول اجتماع.')}>{previous}</Part>
      <Part n={2} title={L('Numbers that moved this week', 'أرقام اتغيّرت الأسبوع ده')} empty={sheet.changes.length ? undefined : L('Nothing moved.', 'مفيش رقم اتحرك.')}><ul className="space-y-1">{sheet.changes.map((c) => <ChangeLine key={c.key} c={c} />)}</ul></Part>
      <Part n={3} title={L('Children who need us', 'أطفال محتاجينّا')} empty={sheet.risk.length ? undefined : L('Nobody at risk 👏', 'مفيش حد في خطر 👏')}>
        <ul className="space-y-1">{sheet.risk.map((r, i) => <li key={i} className="text-sm text-slate-700"><b className="text-slate-900">{r.child}</b> — {r.reasons.map((x) => L(x.en, x.ar)).join('، ')}</li>)}</ul></Part>
      <Part n={4} title={L('What is stuck?', 'إيه اللي واقف؟')} empty={sheet.blocked.length ? undefined : L('Nobody wrote anything.', 'محدش كتب حاجة.')}>
        <ul className="space-y-1">{sheet.blocked.map((r, i) => <li key={i} className="text-sm text-slate-700"><b className="text-slate-900">{r.name}</b> — {r.text}</li>)}</ul></Part>
    </div>
  )
}

export function CloseMeeting({ id, attendees, people, onDone }: { id: string; attendees: { id: string; name: string }[]; people: { id: string; name: string }[]; onDone: () => void }) {
  const [came, setCame] = useState<string[]>(attendees.map((a) => a.id))
  const [notes, setNotes] = useState('')
  const blank = { title: '', assigneeId: '', dueDate: addDays(cairoToday(), 7) }
  const [list, setList] = useState([blank])
  const used = list.filter((d) => d.title.trim())
  const save = useMutation({
    mutationFn: () => fetchApi(`/api/work/meetings/${id}`, { method: 'POST', body: JSON.stringify({ attendeeIds: came, notes: notes || null, decisions: used }) }),
    onSuccess: () => { notify.success(L('Meeting closed — each decision is a task', 'الاجتماع اتقفل — وكل قرار بقى مهمة')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const set = (i: number, v: Partial<typeof blank>) => setList(list.map((x, n) => (n === i ? { ...x, ...v } : x)))
  const box = 'h-11 rounded-md border border-slate-200 bg-white px-2 text-sm'
  return (
    <section className="space-y-2 rounded-xl border-2 border-indigo-200 p-3">
      <h3 className="text-sm font-bold text-slate-900">5. {L('What do we decide?', 'هنقرّر إيه؟')} <span className="text-xs font-normal text-slate-500">{L('(who, and by when)', '(مين، ولحد إمتى)')}</span></h3>
      {list.map((d, i) => (
        <div key={i} className="space-y-1.5 rounded-lg bg-slate-50 p-2">
          <div className="flex gap-1.5"><Input className="h-11" maxLength={200} placeholder={L('The decision', 'القرار')} value={d.title} onChange={(e) => set(i, { title: e.target.value })} />
            <Button size="icon" variant="ghost" className="h-11 w-11 shrink-0" aria-label={L('Remove', 'شيل')} onClick={() => setList(list.length > 1 ? list.filter((_, n) => n !== i) : [blank])}><Trash2 className="h-4 w-4" /></Button></div>
          <div className="flex gap-1.5"><select className={`${box} min-w-0 flex-1`} aria-label={L('Who', 'مين')} value={d.assigneeId} onChange={(e) => set(i, { assigneeId: e.target.value })}><option value="">{L('Who?', 'مين؟')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
            <input type="date" className={box} aria-label={L('By when', 'لحد إمتى')} value={d.dueDate} onChange={(e) => set(i, { dueDate: e.target.value })} /></div>
        </div>
      ))}
      <Button size="sm" variant="ghost" className="min-h-10 gap-1" onClick={() => setList([...list, blank])}><Plus className="h-4 w-4" />{L('Another decision', 'قرار تاني')}</Button>
      <p className="text-xs font-semibold text-slate-600">{L('Who came?', 'مين حضر؟')}</p>
      <div className="flex flex-wrap gap-1.5">{attendees.map((a) => { const on = came.includes(a.id); return <button key={a.id} type="button" aria-pressed={on} onClick={() => setCame(on ? came.filter((x) => x !== a.id) : [...came, a.id])} className={`min-h-10 rounded-full border px-3 text-xs ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>{a.name}</button> })}</div>
      <Textarea rows={2} maxLength={10000} placeholder={L('Notes (optional)', 'ملاحظات (لو فيه)')} value={notes} onChange={(e) => setNotes(e.target.value)} />
      <Button className="min-h-11 w-full" disabled={save.isPending || used.some((d) => !d.assigneeId || !d.dueDate)} onClick={() => save.mutate()}>{L('Close the meeting', 'اقفل الاجتماع')}</Button>
    </section>
  )
}

interface Info { settings: WeeklySettings; canEdit: boolean; places: { id: string; name: string }[]; company: boolean }
const DAYS = [6, 0, 1, 2, 3, 4, 5]

/** «Prepare it now» + the days and hours of the week (company only). */
export function WeeklyBar({ people, onMade }: { people: { id: string; name: string }[]; onMade: () => void }) {
  const qc = useQueryClient()
  const q = useQuery({ queryKey: ['weekly-settings'], queryFn: () => fetchApi<Info>('/api/weekly/settings') })
  const [edit, setEdit] = useState<WeeklySettings | null>(null)
  const make = useMutation({
    mutationFn: (b: { kind: string; campusId?: string }) => fetchApi<{ made: boolean }>('/api/weekly/meetings', { method: 'POST', body: JSON.stringify(b) }),
    onSuccess: (r) => { notify.success(r.made ? L('The sheet is ready', 'الورقة جاهزة') : L('Today’s sheet is already there', 'ورقة النهارده موجودة')); onMade() }, onError: (e: Error) => notify.error(e.message),
  })
  // S2791: the meeting has no fixed day → its next date is written here
  const [next, setNext] = useState<{ to: string; date: string; time: string } | null>(null)
  const plan = useMutation({
    mutationFn: (n: { to: string; date: string; time: string }) => fetchApi<{ moved: boolean }>('/api/weekly/meetings', { method: 'POST', body: JSON.stringify({ ...(n.to === '*' ? { kind: 'INSTRUCTORS' } : { kind: 'BRANCH', campusId: n.to }), date: n.date, time: n.time }) }),
    onSuccess: (r) => { setNext(null); notify.success(r.moved ? L('Moved — everybody in it is told', 'الميعاد اتغيّر، واللي فيه اتبلّغوا') : L('Written — everybody in it is told', 'الميعاد اتحدد، واللي فيه اتبلّغوا')); onMade() }, onError: (e: Error) => notify.error(e.message),
  })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/weekly/settings', { method: 'PUT', body: JSON.stringify(edit) }),
    onSuccess: () => { setEdit(null); notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['weekly-settings'] }) }, onError: (e: Error) => notify.error(e.message),
  })
  const d = q.data
  if (!d) return null
  const s = d.settings, box = 'h-11 rounded-md border border-slate-200 bg-white px-2 text-sm'
  const when = (on: boolean, day: number, t: string) => (on ? `${dayName(day)} ${t}` : L('no fixed day', 'من غير يوم ثابت'))
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1"><h2 className="font-bold text-slate-900">{L('The weekly meeting in 10 minutes', 'اجتماع الأسبوع في 10 دقايق')}</h2>
          <p className="text-xs text-slate-500">{L('Branches', 'الفروع')}: {when(s.branchOn, s.branchDay, s.branchTime)} · {L('Instructors', 'المدربين')}: {when(s.instructorsOn, s.instructorsDay, s.instructorsTime)}</p></div>
        {d.canEdit && <Button size="icon" variant="ghost" className="h-11 w-11" aria-label={L('Days and hours', 'الأيام والمواعيد')} onClick={() => setEdit(edit ? null : s)}><Settings2 className="h-5 w-5" /></Button>}
      </div>
      {edit && (
        <div className="space-y-3 rounded-xl bg-slate-50 p-3">
          {([['checkinOn', 'checkinDay', null, L('Three questions a week — remind on', '3 أسئلة كل أسبوع — التذكير يوم')], ['branchOn', 'branchDay', 'branchTime', L('Branch meeting', 'اجتماع الفرع')], ['instructorsOn', 'instructorsDay', 'instructorsTime', L('Instructors’ meeting', 'اجتماع المدربين')]] as const).map(([on, day, time, label]) => (
            <div key={on} className="space-y-1.5"><label className="flex min-h-10 items-center gap-2 font-medium text-slate-800"><input type="checkbox" className="h-4 w-4" checked={edit[on]} onChange={(e) => setEdit({ ...edit, [on]: e.target.checked })} />{label}</label>
              {edit[on] && <div className="flex gap-1.5"><select className={`${box} flex-1`} aria-label={L('Day', 'اليوم')} value={edit[day]} onChange={(e) => setEdit({ ...edit, [day]: Number(e.target.value) })}>{DAYS.map((x) => <option key={x} value={x}>{dayName(x)}</option>)}</select>{time && <input type="time" className={box} aria-label={L('Hour', 'الساعة')} value={edit[time]} onChange={(e) => e.target.value && setEdit({ ...edit, [time]: e.target.value })} />}</div>}</div>
          ))}
          {edit.instructorsOn && <div className="flex gap-1.5"><select className={`${box} flex-1`} aria-label={L('How often', 'كل قد إيه')} value={edit.instructorsEvery} onChange={(e) => setEdit({ ...edit, instructorsEvery: Number(e.target.value) })}><option value={1}>{L('Every week', 'كل أسبوع')}</option><option value={2}>{L('Every two weeks', 'كل أسبوعين')}</option><option value={4}>{L('Every four weeks', 'كل 4 أسابيع')}</option></select>
            <select className={`${box} min-w-0 flex-1`} aria-label={L('Who leads it', 'مين بيديره')} value={edit.instructorsLeadId ?? ''} onChange={(e) => setEdit({ ...edit, instructorsLeadId: e.target.value || null })}><option value="">{L('Led by: the owner', 'بيديره: المالك')}</option>{people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>}
          <label className="flex min-h-10 items-center gap-2 font-medium text-slate-800"><input type="checkbox" className="h-4 w-4" checked={edit.fridayOn} onChange={(e) => setEdit({ ...edit, fridayOn: e.target.checked })} />{L('Friday board for the owner (10:00)', 'لوحة الجمعة للمالك (الساعة 10)')}</label>
          <Button className="min-h-11 w-full" disabled={save.isPending} onClick={() => save.mutate()}>{L('Save', 'احفظ')}</Button>
        </div>
      )}
      {next && (
        <div className="space-y-2 rounded-xl bg-slate-50 p-3" data-testid="next-meeting">
          {(d.places.length > 1 || d.company) && <select className={`${box} w-full`} aria-label={L('Whose meeting', 'اجتماع مين')} value={next.to} onChange={(e) => setNext({ ...next, to: e.target.value })}><option value="">{L('Whose meeting?', 'اجتماع مين؟')}</option>{d.company && <option value="*">{L('The instructors', 'المدربين')}</option>}{d.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
          <div className="flex gap-1.5"><DateInput className="h-11 min-w-0 flex-1 bg-white" aria-label={L('Day', 'اليوم')} value={next.date} onChange={(e) => setNext({ ...next, date: e.target.value })} /><input type="time" className={box} aria-label={L('Hour', 'الساعة')} value={next.time} onChange={(e) => setNext({ ...next, time: e.target.value })} /></div>
          <div className="flex gap-1.5"><Button className="min-h-11 flex-1" disabled={!next.to || !next.date || !next.time || plan.isPending} onClick={() => plan.mutate(next)}>{L('Save and tell them', 'احفظ وبلّغهم')}</Button><Button variant="ghost" className="min-h-11" onClick={() => setNext(null)}>{L('Cancel', 'إلغاء')}</Button></div>
        </div>
      )}
      <div className="flex flex-wrap gap-1.5">
        {!next && <Button size="sm" className="min-h-11" onClick={() => setNext({ to: d.places.length === 1 && !d.company ? d.places[0].id : '', date: '', time: '' })}>{L('Set the next meeting', 'حدد ميعاد الاجتماع الجاي')}</Button>}
        {d.places.length === 1 ? <Button size="sm" variant="outline" className="min-h-10" disabled={make.isPending} onClick={() => make.mutate({ kind: 'BRANCH', campusId: d.places[0].id })}>{L('Prepare today’s sheet', 'جهّز ورقة النهارده')}</Button>
          : <select className={`${box} min-w-0 flex-1`} disabled={make.isPending} value="" aria-label={L('Prepare the sheet of', 'جهّز ورقة')} onChange={(e) => e.target.value && make.mutate(e.target.value === '*' ? { kind: 'INSTRUCTORS' } : { kind: 'BRANCH', campusId: e.target.value })}><option value="">{L('Prepare today’s sheet for…', 'جهّز ورقة النهارده لـ…')}</option>{d.company && <option value="*">{L('The instructors', 'المدربين')}</option>}{d.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>}
      </div>
    </section>
  )
}
