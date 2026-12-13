'use client'

/**
 * S151 (owner 3/12 «عايز أقدر أعمل قوالب لمشاريع»): make a new project template, change a ready one, hide one, or put a ready
 * one back as it was. Each task: what, which day from the start, who does it (a role), how important.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ask } from '@/components/ui/confirm-dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Plus, Trash2 } from 'lucide-react'

type T = { key: string; icon: string; ar: string; en: string; days: number; tasks: { ar: string; en: string; day: number; role: string; priority?: string }[]; builtIn: boolean; active: boolean; changed: boolean }
const ROLES: [string, string, string][] = [['OWNER', 'Project owner', 'صاحب المشروع'], ['SECRETARY', 'Secretary', 'السكرتيرة'], ['BRANCH_MANAGER', 'Branch manager', 'مدير الفرع'], ['ACCOUNTANT', 'Accountant', 'المحاسب'], ['MARKETING', 'Marketing', 'التسويق'], ['TEACHER', 'Instructor', 'المدرب'], ['ADMIN', 'Admin', 'الإدارة']]
const EMPTY: T = { key: '', icon: '📁', ar: '', en: '', days: 14, tasks: [{ ar: '', en: '', day: 0, role: 'OWNER', priority: 'NORMAL' }], builtIn: false, active: true, changed: false }
const newKey = () => `T_${Date.now().toString(36).toUpperCase()}`

function Editor({ t, onDone }: { t: T; onDone: () => void }) {
  // one key for this form: a double press saves the same template, never two
  const [f, setF] = useState<T>(() => ({ ...t, key: t.key || newKey() }))
  const save = useMutation({
    mutationFn: () => fetchApi('/api/work/templates', { method: 'PUT', body: JSON.stringify(f) }),
    onSuccess: () => { notify.success(L('Template saved', 'القالب اتحفظ')); onDone() },
    onError: (e: Error) => notify.error(e.message),
  })
  const setTask = (i: number, v: Partial<T['tasks'][number]>) => setF({ ...f, tasks: f.tasks.map((x, n) => (n === i ? { ...x, ...v } : x)) })
  const box = 'h-10 rounded-md border border-slate-200 bg-white px-2 text-xs'
  return (
    <div className="space-y-2 rounded-2xl border-2 border-indigo-200 bg-white p-3 text-sm">
      <div className="flex gap-2">
        <Input className="h-11 w-16 text-center" maxLength={4} value={f.icon} onChange={(e) => setF({ ...f, icon: e.target.value })} aria-label={L('Icon', 'الأيقونة')} />
        <Input className="h-11 flex-1" placeholder={L('Template name (e.g. «School trip»)', 'اسم القالب (مثلاً «رحلة مدرسة»)')} value={f.ar} onChange={(e) => setF({ ...f, ar: e.target.value })} />
      </div>
      <label className="flex items-center gap-2 text-xs text-slate-600">{L('The project takes', 'المشروع بياخد')}<Input type="number" min={1} max={365} className="h-10 w-20" value={f.days} onChange={(e) => setF({ ...f, days: Number(e.target.value) || 1 })} />{L('days', 'يوم')}</label>
      <p className="text-xs font-semibold text-slate-600">{L('Its tasks', 'المهام بتاعته')}</p>
      {f.tasks.map((x, i) => (
        <div key={i} className="space-y-1.5 rounded-xl border border-slate-200 p-2">
          <div className="flex gap-1.5">
            <input className={`${box} min-w-0 flex-1`} placeholder={L('The task', 'المهمة')} value={x.ar} onChange={(e) => setTask(i, { ar: e.target.value })} />
            <button type="button" onClick={() => setF({ ...f, tasks: f.tasks.filter((_, n) => n !== i) })} className="flex h-10 w-10 items-center justify-center rounded-md text-slate-400 hover:text-rose-600" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <label className="flex items-center gap-1 text-[11px] text-slate-500">{L('day', 'اليوم')}<input type="number" min={0} max={f.days} className={`${box} w-16`} value={x.day} onChange={(e) => setTask(i, { day: Number(e.target.value) || 0 })} /></label>
            <select className={`${box} min-w-0 flex-1`} value={x.role} onChange={(e) => setTask(i, { role: e.target.value })}>{ROLES.map(([k, en, ar]) => <option key={k} value={k}>{L(en, ar)}</option>)}</select>
            <select className={box} value={x.priority ?? 'NORMAL'} onChange={(e) => setTask(i, { priority: e.target.value })}>{[['NORMAL', 'Normal', 'عادي'], ['HIGH', 'Important', 'مهم'], ['URGENT', 'Urgent', 'عاجل'], ['LOW', 'Low', 'مش مستعجل']].map(([k, en, ar]) => <option key={k} value={k}>{L(en, ar)}</option>)}</select>
          </div>
        </div>
      ))}
      <Button size="sm" variant="outline" className="gap-1" onClick={() => setF({ ...f, tasks: [...f.tasks, { ar: '', en: '', day: Math.min(f.days, (f.tasks.at(-1)?.day ?? 0) + 1), role: 'OWNER', priority: 'NORMAL' }] })}><Plus className="h-4 w-4" />{L('Add a task', 'ضيف مهمة')}</Button>
      <div className="flex gap-2 border-t border-slate-100 pt-2">
        <Button disabled={f.ar.trim().length < 2 || !f.tasks.some((x) => x.ar.trim()) || save.isPending} onClick={() => save.mutate()}>{L('Save the template', 'احفظ القالب')}</Button>
        <Button variant="ghost" onClick={onDone}>{L('Cancel', 'إلغاء')}</Button>
      </div>
    </div>
  )
}

export function TemplatesManager() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['work-templates'], queryFn: () => fetchApi<{ templates: T[]; canEdit: boolean }>('/api/work/templates') })
  const [editing, setEditing] = useState<T | null>(null)
  const refresh = () => { setEditing(null); qc.invalidateQueries({ queryKey: ['work-templates'] }); qc.invalidateQueries({ queryKey: ['work-projects'] }) }
  const toggle = useMutation({ mutationFn: (v: { key: string; active: boolean }) => fetchApi('/api/work/templates', { method: 'PATCH', body: JSON.stringify(v) }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  const reset = useMutation({ mutationFn: (key: string) => fetchApi(`/api/work/templates?key=${key}`, { method: 'DELETE' }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  if (isLoading || !data) return <PageSkeleton variant="list" rows={4} title={false} />
  return (
    <div className="space-y-2">
      {data.canEdit && !editing && <Button size="sm" className="gap-1" onClick={() => setEditing(EMPTY)}><Plus className="h-4 w-4" />{L('New template', 'قالب جديد')}</Button>}
      {editing && <Editor t={editing} onDone={refresh} />}
      {data.templates.map((t) => (
        <div key={t.key} className={`rounded-2xl border bg-white p-3 text-sm ${t.active ? 'border-slate-200' : 'border-dashed border-slate-300 opacity-60'}`}>
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="font-semibold text-slate-900">{t.icon} {L(t.en, t.ar)}</p>
              <p className="text-[11px] text-slate-500">{L(`${t.tasks.length} tasks · ${t.days} days`, `${arCount(t.tasks.length, AR_NOUN.task)} على ${arCount(t.days, AR_NOUN.day)}`)}{t.builtIn ? (t.changed ? ` · ${L('ready, changed', 'جاهز ومعدّل')}` : ` · ${L('ready', 'جاهز')}`) : ` · ${L('made here', 'اتعمل هنا')}`}{!t.active ? ` · ${L('hidden', 'مخفي')}` : ''}</p>
            </div>
            {data.canEdit && (
              <div className="flex shrink-0 flex-wrap justify-end gap-1">
                <button type="button" onClick={() => setEditing({ ...t })} className="min-h-8 rounded-full border border-slate-200 px-2.5 text-xs">{L('Edit', 'عدّل')}</button>
                <button disabled={toggle.isPending} type="button" onClick={() => toggle.mutate({ key: t.key, active: !t.active })} className="min-h-8 rounded-full border border-slate-200 px-2.5 text-xs">{t.active ? L('Hide', 'اخفي') : L('Show', 'اظهر')}</button>
                {(t.changed || !t.builtIn) && <button type="button" onClick={async () => { if (await ask(t.builtIn ? L('Put it back as it was?', 'ترجّعه زي ما كان؟') : L('Delete this template?', 'تمسح القالب ده؟'), { danger: !t.builtIn })) reset.mutate(t.key) }} className="min-h-8 rounded-full border border-slate-200 px-2.5 text-xs text-rose-700">{t.builtIn ? L('Reset', 'رجّعه') : L('Delete', 'امسح')}</button>}
              </div>
            )}
          </div>
        </div>
      ))}
    </div>
  )
}
