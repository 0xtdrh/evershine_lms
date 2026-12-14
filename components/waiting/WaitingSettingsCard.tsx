'use client'

/** Waiting list settings: how many waiting children open a new group (one number for all, and per level), and the company city. */

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { GOVERNORATES } from '@/lib/places/egypt'
import type { WaitingSettings } from '@/lib/waiting/queues-rules'

const field = 'h-11 rounded-lg border border-slate-200 bg-white px-3 text-sm'

export function WaitingSettingsCard({ courses }: { courses: { id: string; name: string }[] }) {
  useI18n()
  const qc = useQueryClient()
  const [course, setCourse] = useState('')
  const [edit, setEdit] = useState<Record<string, string>>({})
  const saved = useQuery({ queryKey: ['waiting-settings'], queryFn: () => fetchApi<WaitingSettings>('/api/waiting-list/settings') })
  const levels = useQuery({ queryKey: ['levels', course], queryFn: () => fetchApi<{ id: string; name: string }[]>(`/api/levels?subjectId=${course}`), enabled: !!course })
  const save = useMutation({
    mutationFn: () => {
      const { all, city, call, ...rest } = edit
      const needed = Object.fromEntries(Object.entries(rest).map(([k, v]) => [k, v ? Number(v) : null]))
      return fetchApi('/api/waiting-list/settings', { method: 'PUT', body: JSON.stringify({ ...(all && { defaultNeeded: Number(all) }), ...(city && { city }), ...(call && { callDays: Number(call) }), needed }) })
    },
    onSuccess: async () => {
      notify.success(L('Saved', 'اتحفظ'))
      await Promise.all(['waiting-settings', 'waiting-queues'].map((k) => qc.invalidateQueries({ queryKey: [k] })))
      setEdit({})
    },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!saved.data) return <p className="text-sm text-slate-500">{saved.isError ? (saved.error as Error).message : L('Loading…', 'بيحمّل…')}</p>
  const s = saved.data
  return (
    <form className="max-w-xl space-y-4 rounded-2xl border border-slate-200 bg-white p-4" onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          <span className="block font-medium">{L('Children that open a new group', 'كام طفل يفتحوا جروب جديد')}</span>
          <span className="text-xs text-slate-500">{L('Used when the group policies set no minimum', 'بيتحسب لو سياسات الجروبات مفيهاش حد أدنى')}</span>
        </span>
        <input type="number" inputMode="numeric" min={1} max={50} required className={`${field} w-20 text-center`} value={edit.all ?? String(s.defaultNeeded)} onChange={(e) => setEdit({ ...edit, all: e.target.value })} />
      </label>
      <label className="flex items-center justify-between gap-3 text-sm">
        <span>
          <span className="block font-medium">{L('Call a waiting family every (days)', 'مكالمة للعيلة المستنية كل كام يوم')}</span>
          <span className="text-xs text-slate-500">{L('Counted from the last time you talked', 'بتتحسب من آخر مرة اتكلمتوا')}</span>
        </span>
        <input type="number" inputMode="numeric" min={7} max={120} required className={`${field} w-20 text-center`} value={edit.call ?? String(s.callDays)} onChange={(e) => setEdit({ ...edit, call: e.target.value })} />
      </label>
      <div className="space-y-2">
        <p className="text-sm font-medium">{L('A different number for a level', 'رقم مختلف لمستوى معيّن')}</p>
        <select aria-label={L('Course', 'الكورس')} className={`${field} w-full`} value={course} onChange={(e) => setCourse(e.target.value)}>
          <option value="">{L('Choose a course', 'اختار كورس')}</option>
          {courses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
        {levels.data?.map((l) => (
          <label key={l.id} className="flex items-center justify-between gap-3 text-sm">
            <span>{l.name}</span>
            <input type="number" inputMode="numeric" min={1} max={50} placeholder={L('general', 'العام')} className={`${field} w-20 text-center`} value={edit[l.id] ?? String(s.needed[l.id] ?? '')} onChange={(e) => setEdit({ ...edit, [l.id]: e.target.value })} />
          </label>
        ))}
      </div>
      <label className="block space-y-1 text-sm">
        <span className="block font-medium">{L('The company city', 'مدينة الشركة')}</span>
        <span className="block text-xs text-slate-500">{L('A branch with no city written counts here. Two queues join only in the same city.', 'أي فرع مالوش مدينة مكتوبة بيتحسب فيها. والطوابير بتتضم في نفس المدينة بس.')}</span>
        <select className={`${field} w-full`} value={edit.city ?? s.city} onChange={(e) => setEdit({ ...edit, city: e.target.value })}>
          {GOVERNORATES.map((g) => <optgroup key={g.key} label={L(g.en, g.ar)}>{g.cities.map((c) => <option key={c.key} value={c.key}>{L(c.en, c.ar)}</option>)}</optgroup>)}
        </select>
      </label>
      <Button type="submit" className="h-11 w-full sm:w-auto" disabled={save.isPending || !Object.keys(edit).length}>{save.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />}{L('Save', 'حفظ')}</Button>
    </form>
  )
}
