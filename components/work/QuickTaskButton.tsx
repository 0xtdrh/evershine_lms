'use client'

/** S170 (owner 3/12): «task» from any page — a task about this student / group / invoice in two seconds (S154 link kept). */
import { useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { ClipboardPlus } from 'lucide-react'
import { BottomSheet } from '@/components/ui/bottom-sheet'

export function QuickTaskButton({ linkType, linkId, label }: { linkType: 'STUDENT' | 'GROUP' | 'INVOICE'; linkId: string; label: string }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ title: '', assigneeId: '', dueDate: cairoToday() })
  const people = useQuery({ queryKey: ['work', 'MINE', ''], queryFn: () => fetchApi<{ people: { id: string; name: string; open?: number }[]; canGive: boolean; me?: string }>('/api/work/tasks?scope=MINE'), enabled: open, retry: false })
  const save = useMutation({
    mutationFn: () => fetchApi('/api/work/tasks', { method: 'POST', body: JSON.stringify({ title: f.title, assigneeId: f.assigneeId || null, dueDate: f.dueDate || null, linkType, linkId }) }),
    onSuccess: () => { notify.success(L('Task saved', 'المهمة اتحفظت')); setOpen(false); setF({ title: '', assigneeId: '', dueDate: cairoToday() }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const box = 'h-11 w-full rounded-md border border-slate-200 bg-white px-2 text-sm'
  return (
    <div className="relative">
      <button type="button" onClick={() => { setOpen(!open); if (!f.title) setF({ ...f, title: label }) }} className="inline-flex min-h-9 items-center gap-1 rounded-md border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700"><ClipboardPlus className="h-4 w-4" />{L('Task', 'مهمة')}</button>
      <BottomSheet open={open} onClose={() => setOpen(false)} title={L('New task', 'مهمة جديدة')}>
        <div className="space-y-2">
          <input className={box} autoFocus value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} placeholder={L('What needs doing?', 'المطلوب إيه؟')} />
          {people.data?.canGive && (
            <select className={box} value={f.assigneeId} onChange={(e) => setF({ ...f, assigneeId: e.target.value })}>
              <option value="">{L('For me', 'ليّا أنا')}</option>
              {[...(people.data.people ?? [])].filter((p) => p.id !== people.data!.me).sort((a, b) => (a.open ?? 0) - (b.open ?? 0)).map((p) => <option key={p.id} value={p.id}>{p.name} ({p.open ?? 0} {L('open', 'مفتوحة')})</option>)}
            </select>
          )}
          <input type="date" className={box} value={f.dueDate} onChange={(e) => setF({ ...f, dueDate: e.target.value })} />
          <button type="button" disabled={f.title.trim().length < 2 || save.isPending} onClick={() => save.mutate()} className="min-h-10 w-full rounded-md bg-indigo-600 text-sm font-semibold text-white disabled:opacity-50">{L('Save the task', 'احفظ المهمة')}</button>
        </div>
      </BottomSheet>
    </div>
  )
}
