'use client'
/** S2734: «my week» — three questions, one minute. A manager also reads his team, the stuck ones first, and answers in a line. */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Lock, Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { PageSkeleton } from '@/components/ui/page-skeleton'

interface Done { text: string; done: boolean }
interface Mine { on: boolean; week: string; due: boolean; doneThisWeek: number; mine: { id: string; done: string; blocked: string | null; isPrivate: boolean; promises: Done[]; reply: string | null } | null; last: { promises: Done[]; reply: string | null } | null }
interface Team { week: string; canRead: boolean; rows: { id: string; name: string; done: string; blocked: string | null; isPrivate: boolean; reply: string | null; promises: Done[] }[]; missing: string[] }

const Promises = ({ list }: { list: Done[] }) => <ul className="space-y-0.5">{list.map((p, i) => <li key={i} className="flex gap-1.5 text-sm text-slate-700"><span>{p.done ? '✅' : '⏳'}</span><span className="min-w-0 flex-1">{p.text}</span></li>)}</ul>

function MyWeek({ d }: { d: Mine }) {
  const qc = useQueryClient()
  const [open, setOpen] = useState(!d.mine)
  const [f, setF] = useState({ done: '', blocked: '', isPrivate: false, promises: [''] })
  useEffect(() => { setF({ done: d.mine?.done ?? '', blocked: d.mine?.blocked ?? '', isPrivate: d.mine?.isPrivate ?? false, promises: [''] }) }, [d])
  const save = useMutation({
    mutationFn: () => fetchApi<Mine>('/api/weekly/checkins', { method: 'POST', body: JSON.stringify({ ...f, blocked: f.blocked || null, promises: f.promises.filter((p) => p.trim()) }) }),
    onSuccess: (r) => { qc.setQueryData(['weekly-mine'], r); qc.invalidateQueries({ queryKey: ['work'] }); setOpen(false); notify.success(L('Saved. What you promised is in your tasks.', 'اتحفظ. واللي وعدت بيه بقى في مهامك.')) },
    onError: (e: Error) => notify.error(e.message),
  })
  const q = 'block text-sm font-semibold text-slate-900', room = 5 - (d.mine?.promises.length ?? 0)
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-3" data-testid="my-week">
      <div>
        <h2 className="font-bold text-slate-900">{L('My week in 3 questions', 'أسبوعي في 3 أسئلة')}</h2>
        <p className="text-xs text-slate-500">{d.doneThisWeek ? L(`You finished ${d.doneThisWeek} task(s) this week.`, `خلّصت ${d.doneThisWeek} مهمة الأسبوع ده.`) : L('One minute, once a week.', 'دقيقة واحدة، مرة في الأسبوع.')}</p>
      </div>
      {!!d.last?.promises.length && <div className="rounded-xl bg-slate-50 p-2"><p className="mb-1 text-xs font-semibold text-slate-500">{L('What you promised last week', 'اللي وعدت بيه الأسبوع اللي فات')}</p><Promises list={d.last.promises} /></div>}
      {d.mine && !open ? (
        <div className="space-y-2 text-sm">
          <p className="text-slate-800">✔ {d.mine.done}</p>
          {d.mine.blocked && <p className="text-amber-900">✋ {d.mine.blocked}{d.mine.isPrivate && <Lock className="ms-1 inline h-3.5 w-3.5" aria-label={L('Only my manager', 'لمديري بس')} />}</p>}
          <Promises list={d.mine.promises} />
          {d.mine.reply && <p className="rounded-xl bg-emerald-50 p-2 text-emerald-900">{L('Your manager', 'مديرك')}: {d.mine.reply}</p>}
          <Button size="sm" variant="outline" className="min-h-10" onClick={() => setOpen(true)}>{L('Change or add', 'عدّل أو زوّد')}</Button>
        </div>
      ) : (
        <div className="space-y-3">
          <label className={q}>{L('1. What did you finish?', '1. خلّصت إيه؟')}<Textarea className="mt-1 font-normal" rows={2} maxLength={600} value={f.done} onChange={(e) => setF({ ...f, done: e.target.value })} placeholder={L('e.g. called all the late families', 'مثلاً: كلّمت كل الأهالي المتأخرين')} /></label>
          <div className="space-y-1">
            <label className={q}>{L('2. Is anything stopping you?', '2. فيه حاجة موقّفاك؟')}<Textarea className="mt-1 font-normal" rows={2} maxLength={600} value={f.blocked} onChange={(e) => setF({ ...f, blocked: e.target.value })} placeholder={L('Leave it empty if nothing', 'سيبها فاضية لو مفيش')} /></label>
            {f.blocked.trim() && <label className="flex min-h-10 items-center gap-2 text-xs text-slate-600"><input type="checkbox" className="h-4 w-4" checked={f.isPrivate} onChange={(e) => setF({ ...f, isPrivate: e.target.checked })} />{L('Only for my manager (otherwise it shows in the weekly meeting)', 'لمديري بس (غير كده بيظهر في اجتماع الأسبوع)')}</label>}
          </div>
          <div className="space-y-1.5">
            <p className={q}>{L('3. What will you do next week?', '3. هتعمل إيه الأسبوع الجاي؟')} <span className="text-xs font-normal text-slate-500">{L('(each one becomes your task)', '(كل واحدة بتبقى مهمة ليك)')}</span></p>
            {!!d.mine?.promises.length && <Promises list={d.mine.promises} />}
            {f.promises.slice(0, Math.max(0, room)).map((p, i) => <Input key={i} className="h-11" maxLength={200} value={p} aria-label={L(`Promise ${i + 1}`, `وعد ${i + 1}`)} onChange={(e) => setF({ ...f, promises: f.promises.map((x, n) => (n === i ? e.target.value : x)) })} />)}
            {f.promises.length < room && <Button size="sm" variant="ghost" className="min-h-10 gap-1" onClick={() => setF({ ...f, promises: [...f.promises, ''] })}><Plus className="h-4 w-4" />{L('Another one', 'واحدة كمان')}</Button>}
          </div>
          <Button className="min-h-11 w-full" disabled={f.done.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>{L('Save my week', 'احفظ أسبوعي')}</Button>
        </div>
      )}
    </section>
  )
}

function TeamRow({ r }: { r: Team['rows'][number] }) {
  const qc = useQueryClient()
  const [text, setText] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: () => fetchApi(`/api/weekly/checkins/${r.id}`, { method: 'PATCH', body: JSON.stringify({ reply: text }) }),
    onSuccess: () => { setText(null); notify.success(L('Sent', 'اتبعت')); qc.invalidateQueries({ queryKey: ['weekly-team'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  return (
    <div className={`space-y-1.5 rounded-2xl border bg-white p-3 text-sm ${r.blocked && !r.reply ? 'border-amber-300' : 'border-slate-200'}`}>
      <p className="font-semibold text-slate-900">{r.name}</p>
      <p className="text-slate-700">✔ {r.done}</p>
      {r.blocked && <p className="rounded-lg bg-amber-50 p-2 text-amber-900">✋ {r.blocked}{r.isPrivate && <span className="ms-1 text-xs">🔒 {L('for you only', 'ليك بس')}</span>}</p>}
      <Promises list={r.promises} />
      {r.reply && <p className="text-xs text-slate-500">{L('You answered', 'رديت')}: {r.reply}</p>}
      {text === null ? <Button size="sm" variant="outline" className="min-h-10" onClick={() => setText('')}>{r.reply ? L('Answer again', 'رد تاني') : L('Answer', 'رد عليه')}</Button>
        : <div className="flex gap-2"><Input autoFocus className="h-11" maxLength={600} value={text} aria-label={L('Your answer', 'ردك')} onChange={(e) => setText(e.target.value)} /><Button className="min-h-11" disabled={text.trim().length < 2 || send.isPending} onClick={() => send.mutate()}>{L('Send', 'ابعت')}</Button></div>}
    </div>
  )
}

export function WeekTab() {
  const mine = useQuery({ queryKey: ['weekly-mine'], queryFn: () => fetchApi<Mine>('/api/weekly/checkins') })
  const team = useQuery({ queryKey: ['weekly-team'], queryFn: () => fetchApi<Team>('/api/weekly/checkins?team=1') })
  if (mine.isLoading || team.isLoading) return <PageSkeleton variant="list" rows={3} title={false} />
  const t = team.data
  return (
    <div className="space-y-3">
      {mine.data?.on && <MyWeek d={mine.data} />}
      {t?.canRead && (
        <section className="space-y-2">
          <h2 className="font-bold text-slate-900">{L('The week of my team', 'أسبوع فريقي')}</h2>
          {t.rows.map((r) => <TeamRow key={r.id} r={r} />)}
          {!t.rows.length && <p className="rounded-2xl border border-dashed border-slate-300 p-4 text-center text-sm text-slate-500">{L('Nobody wrote yet this week.', 'لسه محدش كتب الأسبوع ده.')}</p>}
          {!!t.missing.length && !!t.rows.length && <p className="text-xs text-slate-500">{L('Not yet', 'لسه ماكتبوش')}: {t.missing.join('، ')}</p>}
        </section>
      )}
      {!mine.data?.on && !t?.canRead && <p className="py-6 text-center text-sm text-slate-500">{L('Nothing to answer this week.', 'مفيش أسئلة الأسبوع ده.')}</p>}
    </div>
  )
}
