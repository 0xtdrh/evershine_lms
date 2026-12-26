'use client'

/**
 * S141 «Tasks & projects» (owner 2/12): for staff and instructors.
 * My tasks (list or board: to do / doing / done), tasks I gave, the team (managers), projects with ready templates.
 */
import { LoadFailed } from '@/components/ui/list-empty'
import { ListEmpty } from '@/components/ui/list-empty'
import { useUndo } from '@/hooks/use-undo'
import { InlineText } from '@/components/ui/inline-edit'
import { ICONS } from '@/lib/ui/icons'
import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { AutoTasksPanel } from '@/components/work/AutoTasksPanel'
import { TaskDetails, type DetailTask } from '@/components/work/TaskDetails'
import { TeamReport } from '@/components/work/TeamReport'
import { TemplatesManager } from '@/components/work/TemplatesManager'
import { Meetings } from '@/components/work/Meetings'
import { WeekTab } from '@/components/weekly/WeekTab'
import { PointsBoard, ProjectMoney, ProjectSuggestions } from '@/components/work/ProjectExtras'
import { timeline } from '@/lib/work/report-rules'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { notify } from '@/lib/notify'
import { useUrlTab } from '@/hooks/use-url-tab'
import { showTab } from '@/lib/ui/show-tab'
import { cairoToday } from '@/lib/dates/cairo'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { ask } from '@/components/ui/confirm-dialog'
import { Check, ListChecks, Plus, Repeat as RepeatIcon, Trash2, CalendarDays } from 'lucide-react'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { AccessDenied } from '@/components/AccessDenied'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { ProjectTemplate } from '@/lib/work/rules'
import { taskTitleIn } from '@/lib/work/auto-title'

interface Task extends DetailTask { canManage?: boolean; stepsCount?: { done: number; total: number }; autoKind?: string | null; href?: string | null; escalation?: number; autoClosed?: boolean; id: string; title: string; notes: string | null; status: string; priority: string; dueDate: string | null; repeat: string; projectId: string | null; project: string | null; assigneeId: string; assignee: string; createdBy: string; mine: boolean; late: boolean }
interface TasksData { tasks: Task[]; counts?: { late: number; status: Record<string, number>; shown: number; total: number }; people: { id: string; name: string; role: string; open?: number }[]; canGive: boolean; canSeeTeam: boolean; me?: string }
interface Project { risk?: boolean; reason?: string | null; id: string; title: string; description: string | null; status: string; startDate: string | null; dueDate: string | null; owner: string; template: ProjectTemplate | null; total: number; done: number; late: number; pct: number }

const PRI: Record<string, [string, string, string]> = { URGENT: ['Urgent', 'عاجل', 'bg-rose-600 text-white'], HIGH: ['High', 'مهم', 'bg-amber-100 text-amber-800'], NORMAL: ['', '', ''], LOW: ['Low', 'مش مستعجل', 'bg-slate-100 text-slate-500'] }
const COLS: [string, string, string][] = [['TODO', 'To do', 'لسه'], ['DOING', 'Doing', 'شغال'], ['DONE', 'Done', 'خلص']]
const ROLE: Record<string, [string, string]> = { OWNER: ['Project owner', 'صاحب المشروع'], SECRETARY: ['Secretary', 'السكرتيرة'], BRANCH_MANAGER: ['Branch manager', 'مدير الفرع'], ACCOUNTANT: ['Accountant', 'المحاسب'], MARKETING: ['Marketing', 'التسويق'], TEACHER: ['Instructor', 'المدرب'], ADMIN: ['Admin', 'الإدارة'] }
const day = (d: string | null) => (d ? new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { day: 'numeric', month: 'short', timeZone: 'UTC' }) : '')

function TaskForm({ people, canGive, projectId, onDone }: { people: TasksData['people']; canGive: boolean; projectId?: string | null; onDone: () => void }) {
  const [f, setF] = useState({ title: '', notes: '', assigneeId: '', dueDate: cairoToday(), priority: 'NORMAL', repeat: 'NONE' })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/work/tasks', { method: 'POST', body: JSON.stringify({ ...f, assigneeId: f.assigneeId || null, dueDate: f.dueDate || null, notes: f.notes || null, projectId: projectId ?? null }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظت')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const box = 'h-11 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
  return (
    <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
      <Input className="h-11" placeholder={L('What needs doing?', 'المطلوب إيه؟')} value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} />
      <textarea className="min-h-[60px] w-full rounded-md border border-slate-200 p-2" placeholder={L('Details (optional)', 'تفاصيل (اختياري)')} value={f.notes} onChange={(e) => setF({ ...f, notes: e.target.value })} />
      <div className="grid grid-cols-2 gap-2">
        {canGive && <select className={`${box} col-span-2`} value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })}><option value="">{L('For me', 'ليّا أنا')}</option>{[...people].sort((a, b) => (a.open ?? 0) - (b.open ?? 0)).map((p, n) => <option key={p.id} value={p.id}>{p.name} ({p.open ?? 0} {L('open', 'مفتوحة')}){n === 0 ? ` · ${L('least busy', 'الأقل شغل')}` : ''}</option>)}</select>}
        <input type="date" className={box} value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
        <select className={box} value={f.priority} onChange={(e) => setF({ ...f, priority: e.target.value })}>{['URGENT', 'HIGH', 'NORMAL', 'LOW'].map((p) => <option key={p} value={p}>{p === 'NORMAL' ? L('Normal', 'عادي') : L(PRI[p][0], PRI[p][1])}</option>)}</select>
        <select className={`${box} col-span-2`} value={f.repeat} onChange={(e) => setF({ ...f, repeat: e.target.value })}>{[['NONE', 'Once', 'مرة واحدة'], ['DAILY', 'Every day', 'كل يوم'], ['WEEKLY', 'Every week', 'كل أسبوع'], ['MONTHLY', 'Every month', 'كل شهر']].map(([k, en, ar]) => <option key={k} value={k}>{L(en, ar)}</option>)}</select>
      </div>
      <div className="flex gap-2"><Button disabled={f.title.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>{L('Save', 'حفظ')}</Button><Button variant="ghost" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button></div>
    </div>
  )
}

function TaskRow({ t, onMove, onDelete, onDate, showWho, others }: { t: Task; onMove: (s: string) => void; onDelete: () => void; onDate: (d: string) => Promise<unknown>; showWho: boolean; others: { id: string; title: string }[] }) {
  const next = t.status === 'TODO' ? 'DOING' : t.status === 'DOING' ? 'DONE' : 'TODO'
  const [open, setOpen] = useState(false)
  return (
    <div className={`flex items-start gap-2 rounded-xl border bg-white p-2.5 text-sm ${t.late ? 'border-rose-300' : 'border-slate-200'} ${t.status === 'DONE' ? 'opacity-60' : ''}`}>
      <button type="button" onClick={() => onMove(t.status === 'DONE' ? 'TODO' : 'DONE')} aria-label={L('Done', 'خلصت')} className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 ${t.status === 'DONE' ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300'}`}>{t.status === 'DONE' && <Check className="h-4 w-4" />}</button>
      <div className="min-w-0 flex-1">
        <button type="button" onClick={() => setOpen(!open)} className="block w-full text-start"><p className={`font-medium text-slate-900 ${t.status === 'DONE' ? 'line-through' : ''}`}>{taskTitleIn(t.title, t.autoKind, L('en', 'ar') as 'en' | 'ar')}{t.blocked ? ' ⏳' : ''}{t.waitingCheck ? ' 🔎' : ''}</p></button>
        {/* S903: say what a blocked task waits for */}
        {t.blocked && t.dependsOn && <p className="text-[11px] text-amber-700">⏳ {L('Waits for', 'مستنية')}: «{t.dependsOn.title}»</p>}
        <p className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500">
          {/* S355: whoever may change the task moves its date from the list */}
          {t.canManage && !t.autoKind && t.status !== 'DONE'
            ? <span className={t.late ? 'font-bold text-rose-600' : ''}>{t.late ? L('late · ', 'متأخرة · ') : ''}<InlineText type="date" label={L('Date', 'الميعاد')} value={t.dueDate ?? ''} placeholder={L('+ date', '+ ميعاد')} render={(v) => <span>{day(v)}</span>}
                onSave={(v) => onDate(v)} /></span>
            : t.dueDate && <span className={t.late ? 'font-bold text-rose-600' : ''}>{t.late ? L('late · ', 'متأخرة · ') : ''}{day(t.dueDate)}</span>}
          {PRI[t.priority]?.[0] && <span className={`rounded-full px-1.5 ${PRI[t.priority][2]}`}>{L(PRI[t.priority][0], PRI[t.priority][1])}</span>}
          {t.repeat !== 'NONE' && <RepeatIcon className="h-3 w-3" />}
          {t.project && <span>📁 {t.project}</span>}
          {showWho && <span>👤 {t.assignee}</span>}
          {t.status === 'DOING' && <span className="text-indigo-600">{L('doing', 'شغال')}</span>}
          {t.autoKind && <span className="rounded-full bg-slate-100 px-1.5">⚙️ {L('automatic', 'تلقائية')}</span>}
          {!!t.stepsCount?.total && <span>☑ {t.stepsCount.done}/{t.stepsCount.total}</span>}
          {!!t.escalation && t.status !== 'DONE' && <span className="rounded-full bg-rose-100 px-1.5 text-rose-700">{t.escalation === 1 ? L('with the manager', 'عند المدير') : L('with the owner', 'عند المالك')}</span>}
          {t.autoClosed && <span className="text-emerald-700">{L('closed by itself (solved)', 'اتقفلت لوحدها (اتحلّت)')}</span>}
        </p>
        {t.notes && !t.autoKind && <p className="mt-0.5 line-clamp-2 text-xs text-slate-500">{t.notes}</p>}
        {open && <TaskDetails t={t} giver={!!t.canManage} others={others} />}
        {t.href && t.status !== 'DONE' && <Link href={t.href} className="mt-1 inline-flex min-h-8 items-center rounded-full bg-indigo-50 px-2.5 text-[11px] font-semibold text-indigo-700">{L('Open', 'افتح')} ←</Link>}
      </div>
      <div className="flex shrink-0 flex-col gap-1">
        {t.status !== 'DONE' && <button type="button" onClick={() => onMove(next)} className="min-h-8 rounded-full border border-slate-200 px-2 text-[11px]">{next === 'DOING' ? L('Start', 'ابدأ') : L('Done', 'خلصت')}</button>}
        <button type="button" onClick={onDelete} className="flex min-h-8 items-center justify-center rounded-full text-slate-400 hover:text-rose-600" aria-label={L('Delete', 'امسح')}><Trash2 className="h-3.5 w-3.5" /></button>
      </div>
    </div>
  )
}

function Tasks({ scope, projectId, addTick = 0 }: { scope: 'MINE' | 'GIVEN' | 'TEAM'; projectId?: string; addTick?: number }) {
  const qc = useQueryClient()
  const [adding, setAdding] = useState(false)
  // the page header's «New task» (screens batch 1) opens the form here
  useEffect(() => { if (addTick > 0) setAdding(true) }, [addTick])
  // S902: on a phone the form opens below the numbers — bring it into view
  const formRef = useRef<HTMLDivElement>(null)
  useEffect(() => { if (adding) requestAnimationFrame(() => formRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })) }, [adding])
  const [board, setBoard] = useState(false)
  const [line, setLine] = useState(false)
  const key = ['work', scope, projectId ?? '']
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: key, queryFn: () => fetchApi<TasksData>(`/api/work/tasks?scope=${scope}${projectId ? `&projectId=${projectId}` : ''}`) })
  const refresh = () => { qc.invalidateQueries({ queryKey: ['work'] }); qc.invalidateQueries({ queryKey: ['work-projects'] }) }
  const move = useMutation({ mutationFn: ({ id, status }: { id: string; status: string }) => fetchApi(`/api/work/tasks/${id}`, { method: 'PATCH', body: JSON.stringify({ status }) }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  // S326: deleting a task = gone at once + «تراجع» for a few seconds (no «are you sure?»)
  const undo = useUndo()
  const del = (id: string) => undo.run(id, L('Task deleted', 'المهمة اتمسحت'), async () => { await fetchApi(`/api/work/tasks/${id}`, { method: 'DELETE' }); refresh() })
  if (isError) return <LoadFailed onRetry={() => { void refetch() }} />
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  const rows = (s: Task[]) => s.filter((t) => !undo.hidden(t.id)).map((t) => <TaskRow key={t.id} t={t} showWho={scope !== 'MINE'} others={data.tasks.filter((x) => x.status !== 'DONE').map((x) => ({ id: x.id, title: x.title }))} onMove={(status) => move.mutate({ id: t.id, status })}
    onDate={async (dueDate) => { await fetchApi(`/api/work/tasks/${t.id}`, { method: 'PATCH', body: JSON.stringify({ title: t.title, notes: t.notes, assigneeId: t.assigneeId, dueDate: dueDate || null, priority: t.priority, repeat: t.repeat, projectId: t.projectId }) }); refresh() }} onDelete={() => del(t.id)} />)
  // real numbers from the server (every matching task); the list itself is capped
  const late = data.counts?.late ?? data.tasks.filter((t) => t.late).length
  const colCount = (s: string) => data.counts?.status[s] ?? data.tasks.filter((t) => t.status === s).length
  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {/* «My tasks» uses the page header's «New task» (screens batch 1) */}
        {scope !== 'TEAM' && !adding && (scope !== 'MINE' || !!projectId) && <Button size="sm" className="gap-1" onClick={() => setAdding(true)}><Plus className="h-4 w-4" />{L('New task', 'مهمة جديدة')}</Button>}
        {late > 0 && <span className="rounded-full bg-rose-100 px-2 py-0.5 text-xs font-semibold text-rose-700">{late} {L('late', 'متأخرة')}</span>}
        {projectId && <button type="button" onClick={() => { setLine(!line); setBoard(false) }} className="ms-auto min-h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold">{line ? L('List', 'قايمة') : L('Time line', 'خط زمني')}</button>}
        <button type="button" onClick={() => { setBoard(!board); setLine(false) }} className={`${projectId ? '' : 'ms-auto '}min-h-9 rounded-full border border-slate-200 bg-white px-3 text-xs font-semibold`}>{board ? L('List', 'قايمة') : L('Board', 'لوحة')}</button>
      </div>
      {adding && <div ref={formRef} className="scroll-mt-20"><TaskForm people={data.people.filter((p) => p.id !== data.me)} canGive={data.canGive} projectId={projectId} onDone={() => { setAdding(false); refresh() }} /></div>}
      {!data.tasks.length ? <ListEmpty good={scope === 'MINE'} compact icon={ICONS.task} title={scope === 'MINE' ? L('Nothing on your list 👌', 'مفيش مهام عليك 👌') : L('No tasks here yet', 'لسه مفيش مهام هنا')}
        hint={scope === 'GIVEN' ? L('Give a task to someone in the team and follow it here.', 'ادّي مهمة لحد من الفريق وتابعها من هنا.') : L('Add a task for yourself, or start a project from a ready template.', 'ضيف مهمة لنفسك، أو ابدأ مشروع من قالب جاهز.')}
        action={scope !== 'TEAM' ? { label: L('New task', 'مهمة جديدة'), onClick: () => setAdding(true), icon: Plus } : null} /> : line ? (
        <div className="space-y-2">{timeline(data.tasks).map((w) => <div key={w.week ?? 'none'} className="space-y-1.5"><p className="text-xs font-bold text-slate-500">{w.week ? `${L('Week of', 'أسبوع')} ${day(w.week)}` : L('No date', 'من غير ميعاد')}</p>{rows(w.tasks)}</div>)}</div>
      ) : board ? (
        <div className="-mx-1 flex snap-x gap-2 overflow-x-auto px-1 pb-2">
          {COLS.map(([s, en, ar]) => (
            <div key={s} className="w-[80vw] max-w-xs shrink-0 snap-start space-y-1.5 rounded-2xl bg-slate-100 p-2 sm:w-1/3">
              <p className="px-1 text-xs font-bold text-slate-600">{L(en, ar)} · {colCount(s)}</p>
              {rows(data.tasks.filter((t) => t.status === s))}
            </div>
          ))}
        </div>
      ) : <>
        <div className="space-y-1.5 tn-stagger">{rows(data.tasks.filter((t) => t.status !== 'DONE'))}</div>
        {/* finished ones stay folded: the list is for what is left */}
        {data.tasks.some((t) => t.status === 'DONE') && (
          <details className="rounded-2xl border border-slate-200 bg-white p-2">
            <summary className="min-h-10 cursor-pointer content-center px-1 text-sm font-semibold text-slate-600">{L(`Finished (${data.tasks.filter((t) => t.status === 'DONE').length})`, `اللي خلص (${data.tasks.filter((t) => t.status === 'DONE').length})`)}</summary>
            <div className="space-y-1.5">{rows(data.tasks.filter((t) => t.status === 'DONE'))}</div>
          </details>
        )}
      </>}
      {!!data.counts && data.counts.total > data.counts.shown && <p className="text-center text-xs text-slate-500">{L(`Showing ${data.counts.shown} of ${data.counts.total} tasks.`, `ظاهر ${data.counts.shown} من ${arCount(data.counts.total, AR_NOUN.task)}.`)}</p>}
    </div>
  )
}

function Projects() {
  const qc = useQueryClient()
  const { data, isLoading, isError: projectsFailed, refetch: refetchProjects } = useQuery({ queryKey: ['work-projects'], queryFn: () => fetchApi<{ projects: Project[]; templates: ProjectTemplate[] }>('/api/work/projects') })
  const people = useQuery({ queryKey: ['work', 'MINE', ''], queryFn: () => fetchApi<TasksData>('/api/work/tasks?scope=MINE') })
  const [open, setOpen] = useState<string | null>(null)
  const [form, setForm] = useState<null | { title: string; templateKey: string; startDate: string; ownerId: string; people: Record<string, string> }>(null)
  const save = useMutation({
    mutationFn: () => fetchApi('/api/work/projects', { method: 'POST', body: JSON.stringify({ ...form, templateKey: form!.templateKey || null, ownerId: form!.ownerId || null }) }),
    onSuccess: () => { notify.success(L('Project made — everyone got their tasks', 'المشروع اتعمل — وكل واحد وصلته مهامه')); setForm(null); qc.invalidateQueries({ queryKey: ['work-projects'] }); qc.invalidateQueries({ queryKey: ['work'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const status = useMutation({ mutationFn: (v: { id: string; status: string }) => fetchApi('/api/work/projects', { method: 'PATCH', body: JSON.stringify(v) }), onSuccess: () => qc.invalidateQueries({ queryKey: ['work-projects'] }) })
  if (projectsFailed) return <LoadFailed onRetry={() => { void refetchProjects() }} />
  if (isLoading || !data) return <PageSkeleton variant="list" rows={3} title={false} />
  const canGive = people.data?.canGive
  const tpl = data.templates.find((t) => t.key === form?.templateKey)
  const roles = tpl ? [...new Set(tpl.tasks.map((x) => x.role))] : []
  const box = 'h-11 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
  return (
    <div className="space-y-3">
      <ProjectSuggestions />
      {canGive && !form && <Button size="sm" className="gap-1" onClick={() => setForm({ title: '', templateKey: '', startDate: cairoToday(), ownerId: '', people: {} })}><Plus className="h-4 w-4" />{L('New project', 'مشروع جديد')}</Button>}
      {form && (
        <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
          <p className="text-xs font-semibold text-slate-600">{L('Start from a ready template', 'ابدأ من قالب جاهز')}</p>
          <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            <button type="button" onClick={() => setForm({ ...form, templateKey: '' })} className={`min-h-10 shrink-0 rounded-full border px-3 text-xs ${!form.templateKey ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}>{L('Empty', 'فاضي')}</button>
            {data.templates.map((t) => <button key={t.key} type="button" onClick={() => setForm({ ...form, templateKey: t.key, title: form.title || L(t.en, t.ar) })} className={`min-h-10 shrink-0 rounded-full border px-3 text-xs ${form.templateKey === t.key ? 'border-indigo-500 bg-indigo-50' : 'border-slate-200'}`}>{t.icon} {L(t.en, t.ar)}</button>)}
          </div>
          {tpl && <p className="rounded-lg bg-slate-50 p-2 text-xs text-slate-500">{L(`${tpl.tasks.length} tasks over ${tpl.days} days`, `${arCount(tpl.tasks.length, AR_NOUN.task)} على ${arCount(tpl.days, AR_NOUN.day)}`)}: {tpl.tasks.slice(0, 3).map((x) => L(x.en, x.ar)).join('، ')}…</p>}
          <Input className="h-11" placeholder={L('Project name', 'اسم المشروع')} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
          <label className="block text-xs text-slate-500">{L('Starts', 'يبدأ')}<input type="date" className={box} value={form.startDate} onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
          <select className={box} value={form.ownerId} onChange={(e) => setForm({ ...form, ownerId: e.target.value })}><option value="">{L('Owner: me', 'صاحب المشروع: أنا')}</option>{people.data?.people.filter((p) => p.id !== people.data?.me).map((p) => <option key={p.id} value={p.id}>{L('Owner', 'صاحبه')}: {p.name}</option>)}</select>
          {roles.filter((r) => r !== 'OWNER').map((r) => (
            <select key={r} className={box} value={form.people[r] ?? ''} onChange={(e) => setForm({ ...form, people: { ...form.people, [r]: e.target.value } })}>
              <option value="">{L(ROLE[r][0], ROLE[r][1])}: {L('the owner', 'صاحب المشروع')}</option>
              {people.data?.people.map((p) => <option key={p.id} value={p.id}>{L(ROLE[r][0], ROLE[r][1])}: {p.name}</option>)}
            </select>
          ))}
          <div className="flex gap-2"><Button disabled={form.title.trim().length < 2 || save.isPending} onClick={() => save.mutate()}>{L('Make the project', 'اعمل المشروع')}</Button><Button variant="ghost" onClick={() => setForm(null)}>{L('Cancel', 'إلغاء')}</Button></div>
        </div>
      )}
      {!data.projects.length && <p className="py-6 text-center text-sm text-slate-500">{L('No projects yet.', 'لسه مفيش مشاريع.')}</p>}
      {data.projects.map((p) => (
        <div key={p.id} className={`space-y-2 rounded-2xl border bg-white p-3 text-sm ${p.late ? 'border-rose-300' : 'border-slate-200'} ${p.status !== 'ACTIVE' ? 'opacity-70' : ''}`}>
          <button type="button" onClick={() => setOpen(open === p.id ? null : p.id)} className="block w-full text-start">
            <div className="flex items-center justify-between gap-2"><p className="font-semibold text-slate-900">{p.template?.icon ?? '📁'} {p.title}</p><span className="shrink-0 text-xs text-slate-500">{p.done}/{p.total}</span></div>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100"><div className={`h-full rounded-full ${p.late ? 'bg-rose-500' : 'bg-emerald-500'}`} style={{ width: `${p.pct}%` }} /></div>
            {p.risk && <p className="mt-1 inline-block rounded-full bg-rose-100 px-2 text-[11px] font-semibold text-rose-700">⚠️ {p.reason === 'LATE' ? L('At risk: tasks are late', 'في خطر: فيه مهام متأخرة') : L('At risk: behind the time', 'في خطر: متأخر عن الوقت')}</p>}
            <p className="mt-1 text-[11px] text-slate-500">👤 {p.owner}{p.dueDate ? ` · ${L('ends', 'ينتهي')} ${day(p.dueDate)}` : ''}{p.late ? ` · ${L('late', 'متأخر')}` : ''}{p.status === 'DONE' ? ` · ${L('done', 'خلص')}` : p.status === 'CANCELLED' ? ` · ${L('cancelled', 'اتلغى')}` : ''}</p>
          </button>
          {open === p.id && (
            <div className="space-y-2 border-t border-slate-100 pt-2">
              <ProjectMoney projectId={p.id} />
              <Tasks scope="MINE" projectId={p.id} />
              {p.status === 'ACTIVE' ? <div className="flex gap-2"><Button disabled={status.isPending} size="sm" variant="outline" onClick={() => status.mutate({ id: p.id, status: 'DONE' })}>{L('Project done', 'المشروع خلص')}</Button><Button disabled={status.isPending} size="sm" variant="ghost" onClick={() => status.mutate({ id: p.id, status: 'CANCELLED' })}>{L('Cancel it', 'الغيه')}</Button></div>
                : <Button disabled={status.isPending} size="sm" variant="outline" onClick={() => status.mutate({ id: p.id, status: 'ACTIVE' })}>{L('Open again', 'افتحه تاني')}</Button>}
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

export default function WorkPage() {
  useI18n()
  const { role } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  const meta = useQuery({ queryKey: ['work', 'MINE', ''], queryFn: () => fetchApi<TasksData>('/api/work/tasks?scope=MINE') })
  const t = tab ?? 'mine'
  const [addTick, setAddTick] = useState(0)
  const tabs: [string, string][] = [['mine', L('My tasks', 'مهامي')], ...(meta.data?.canGive ? [['given', L('I gave', 'اللي إديتها')] as [string, string]] : []), ...(meta.data?.canSeeTeam ? [['team', L('Team', 'الفريق')] as [string, string]] : []), ['week', L('My week', 'أسبوعي')], ['projects', L('Projects', 'المشاريع')], ['meetings', L('Meetings', 'الاجتماعات')], ['templates', L('Templates', 'القوالب')], ...(meta.data?.canSeeTeam ? [['auto', L('Automatic', 'تلقائية')] as [string, string], ['report', L('Report', 'التقرير')] as [string, string]] : [])]
  if (['STUDENT', 'PARENT', 'GUARDIAN'].includes(role ?? '')) return <AccessDenied title={L('Tasks & projects', 'المهام والمشاريع')} message={L('This page is for the team.', 'الصفحة دي للفريق بس.')} />
  return (
    <PageFrame phoneBar width="max-w-3xl">
      <PageHeader
        icon={ICONS.task}
        title={L('Tasks & projects', 'المهام والمشاريع')}
        help={L('Your tasks, the ones you gave, and projects from ready templates. Late ones go to the manager.', 'مهامك، واللي إديتها لغيرك، والمشاريع من قوالب جاهزة. المتأخر بيروح للمدير.')}
        primary={{ label: L('New task', 'مهمة جديدة'), icon: Plus, onClick: () => { setTab('mine'); setAddTick((n) => n + 1) } }}
        more={[{ label: L('My calendar', 'جدولي'), href: '/dashboard/schedule', icon: CalendarDays }]}
      />
      {/* S320 / S366: mine today / late open «My tasks», waiting on others opens «I gave» */}
      <ScreenNumbers
        screen="tasks"
        pick={(n) => n.key === 'MINE_TODAY' || n.key === 'LATE' ? { active: t === 'mine', onClick: () => setTab('mine') }
          : n.key === 'GIVEN_OPEN' && meta.data?.canGive ? { active: t === 'given', onClick: () => setTab('given') }
          : undefined}
      />
      <AttentionLine screen="tasks" />
      <div className="-mx-1 flex gap-1 overflow-x-auto rounded-xl bg-slate-100 p-1 text-sm font-semibold">
        {tabs.map(([k, label]) => <button key={k} ref={t === k ? showTab : undefined} type="button" onClick={() => setTab(k)} className={`min-h-10 flex-1 whitespace-nowrap rounded-lg px-3 ${t === k ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-500'}`}>{label}</button>)}
      </div>
      {t === 'mine' && <Tasks scope="MINE" addTick={addTick} />}
      {t === 'given' && <Tasks scope="GIVEN" />}
      {t === 'team' && <Tasks scope="TEAM" />}
      {t === 'projects' && <Projects />}
      {t === 'auto' && <AutoTasksPanel />}
      {t === 'report' && <><PointsBoard /><TeamReport /></>}
      {t === 'templates' && <TemplatesManager />}
      {t === 'week' && <WeekTab />}
      {t === 'meetings' && <Meetings canCreate={!!meta.data?.canGive} people={meta.data?.people ?? []} />}
    </PageFrame>
  )
}
