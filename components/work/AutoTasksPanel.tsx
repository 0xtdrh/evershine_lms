'use client'

/**
 * Tasks development batch 1 (owner 3/12): the automatic tasks — the daily front-desk list and tasks made by system
 * events. Each kind: on / off, for whom (a role in the branch or a named person), hours before it is late; late ones
 * climb to the branch manager, then the owner. Managers (work_tasks:update) change it.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import type { AutoKind, Assignee } from '@/lib/work/auto-rules'

const NL = String.fromCharCode(10)
type KindSetting ={ on: boolean; assignee: Assignee; hours: number }
interface Data { settings: { kinds: Record<string, KindSetting>; escalateAfterHours: number; shrinkBelow: number; shiftLists?: Record<string, string[]> }; kinds: AutoKind[]; people: { id: string; name: string }[]; canEdit: boolean }
const ROLES: [string, string, string][] = [['SECRETARY', 'Secretary of the branch', 'سكرتيرة الفرع'], ['BRANCH_MANAGER', 'Branch manager', 'مدير الفرع'], ['ACCOUNTANT', 'Accountant', 'المحاسب'], ['MARKETING', 'Marketing', 'التسويق']]

export function AutoTasksPanel() {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['work-auto'], queryFn: () => fetchApi<Data>('/api/work/auto') })
  const [s, setS] = useState<Data['settings'] | null>(null)
  useEffect(() => { if (data) setS(data.settings) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/work/auto', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['work-auto'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const run = useMutation({
    mutationFn: () => fetchApi<{ made: number; closed: number; escalated: number }>('/api/work/auto', { method: 'POST' }),
    onSuccess: (r) => { notify.success(L(`Made ${r.made}, closed ${r.closed}`, `اتعمل ${r.made} واتقفل ${r.closed}`)); qc.invalidateQueries({ queryKey: ['work'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data || !s) return <PageSkeleton variant="list" rows={5} title={false} />
  const set = (k: string, v: Partial<KindSetting>) => setS({ ...s, kinds: { ...s.kinds, [k]: { ...s.kinds[k], ...v } } })
  const who = (a: Assignee) => (a.kind === 'USER' ? `U:${a.userId}` : `R:${a.role}`)
  const fromWho = (v: string): Assignee => (v.startsWith('U:') ? { kind: 'USER', userId: v.slice(2) } : { kind: 'ROLE', role: v.slice(2) })
  const box = 'h-10 min-w-0 flex-1 rounded-md border border-slate-200 bg-white px-2 text-xs'
  const group = (when: 'DAILY' | 'EVENT', title: [string, string], hint: [string, string]) => (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
      <h2 className="font-bold text-slate-900">{L(title[0], title[1])}</h2>
      <p className="text-xs text-slate-500">{L(hint[0], hint[1])}</p>
      {data.kinds.filter((k) => k.when === when).map((k) => {
        const v = s.kinds[k.key]
        return (
          <div key={k.key} className={`space-y-1.5 rounded-xl border p-2 ${v.on ? 'border-slate-200' : 'border-dashed border-slate-200 opacity-60'}`}>
            <label className="flex items-center gap-2 font-medium"><input type="checkbox" className="h-4 w-4" checked={v.on} disabled={!data.canEdit} onChange={(e) => set(k.key, { on: e.target.checked })} />{L(k.en, k.ar)}</label>
            <div className="flex flex-wrap items-center gap-2">
              <select className={box} disabled={!data.canEdit} value={who(v.assignee)} onChange={(e) => set(k.key, { assignee: fromWho(e.target.value) })}>
                {ROLES.map(([r, en, ar]) => <option key={r} value={`R:${r}`}>{L(en, ar)}</option>)}
                {data.people.map((p) => <option key={p.id} value={`U:${p.id}`}>{p.name}</option>)}
              </select>
              <label className="flex items-center gap-1 text-xs text-slate-600">{L('within', 'خلال')}<Input type="number" min={1} max={240} className="h-10 w-16" disabled={!data.canEdit} value={v.hours} onChange={(e) => set(k.key, { hours: Number(e.target.value) || 1 })} />{L('h', 'ساعة')}</label>
            </div>
          </div>
        )
      })}
    </section>
  )
  return (
    <div className="space-y-3">
      {group('DAILY', ['Every morning, for each branch', 'كل يوم الصبح، لكل فرع'], ['Made only when there is something (no late invoice = no task); a role goes to the person of the branch with the fewest open tasks.', 'بتتعمل بس لو فيه حاجة (مفيش فاتورة متأخرة = مفيش مهمة)، والدور بيروح لأقل حد عنده شغل في الفرع.'])}
      {group('EVENT', ['From what happens in the system', 'من أحداث السيستم'], ['One task per thing; it closes by itself when the thing is solved.', 'مهمة واحدة لكل حاجة، وبتتقفل لوحدها لما الحاجة تتحل.'])}
      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
        <h2 className="font-bold text-slate-900">{L('Open / close the branch — the lists', 'فتح وقفل الفرع — القوايم')}</h2>
        <p className="text-xs text-slate-500">{L('One step per line; each branch gets these as ticks every day.', 'خطوة في كل سطر؛ كل فرع بياخدها علامات كل يوم.')}</p>
        {(['OPEN_BRANCH', 'CLOSE_BRANCH'] as const).map((k) => (
          <label key={k} className="block space-y-1 text-xs text-slate-600">{k === 'OPEN_BRANCH' ? L('Opening', 'الفتح') : L('Closing', 'القفل')}
            <textarea className="min-h-[110px] w-full rounded-md border border-slate-200 p-2 text-sm" disabled={!data.canEdit} value={(s.shiftLists?.[k] ?? []).join(NL)} onChange={(e) => setS({ ...s, shiftLists: { ...(s.shiftLists ?? {}), [k]: e.target.value.split(NL) } })} />
          </label>
        ))}
      </section>
      <section className="flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-sm">
        <label className="flex items-center gap-1">{L('Late ones go to the branch manager after', 'المتأخر يروح لمدير الفرع بعد')}<Input type="number" min={1} max={240} className="h-10 w-16" disabled={!data.canEdit} value={s.escalateAfterHours} onChange={(e) => setS({ ...s, escalateAfterHours: Number(e.target.value) || 24 })} />{L('h, and to the owner after twice that', 'ساعة، وللمالك بعد الضعف')}</label>
        <label className="flex items-center gap-1">{L('A running group «lost students» under', 'جروب شغال «قلّ» تحت')}<Input type="number" min={1} max={50} className="h-10 w-16" disabled={!data.canEdit} value={s.shrinkBelow} onChange={(e) => setS({ ...s, shrinkBelow: Number(e.target.value) || 3 })} />{L('students', 'طلاب')}</label>
      </section>
      {data.canEdit && <div className="flex flex-wrap gap-2"><Button onClick={() => save.mutate()} disabled={save.isPending}>{L('Save', 'حفظ')}</Button><Button variant="outline" onClick={() => run.mutate()} disabled={run.isPending}>{L('Check now', 'افحص دلوقتي')}</Button></div>}
    </div>
  )
}
