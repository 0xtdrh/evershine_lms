'use client'

/**
 * Partners B1, on the partners list: (S792) open the portal with sample data for each way of working — to show a body
 * what it gets before it signs; and the minutes of travel between places (the calendar flags an instructor who cannot
 * get from one place to the next in time).
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Eye, Plus, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { COOP_LABELS, COOPS } from '@/lib/partner-portal/rules'

export function PortalDemoRow() {
  return (
    <section className="rounded-xl border border-slate-200 bg-white p-3">
      <h2 className="text-sm font-bold text-slate-900">{L('Show the portal to a body before it signs', 'ورّي البوابة لجهة قبل ما تتعاقد')}</h2>
      <p className="text-xs text-slate-500">{L('Sample data only — nothing here is real or saved.', 'بيانات مثال بس — مفيش حاجة هنا حقيقية ولا بتتحفظ.')}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {COOPS.map((c) => (
          <a key={c} href={`/partner?as=demo:${c}`} target="_blank" rel="noopener" className="inline-flex h-9 items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 text-xs font-semibold text-slate-800 hover:border-indigo-400">
            <Eye className="h-3.5 w-3.5" />{L(COOP_LABELS[c].en, COOP_LABELS[c].ar)}
          </a>
        ))}
      </div>
    </section>
  )
}

interface Travel { pairs: { a: string; b: string; minutes: number }[]; places: { id: string; name: string }[] }
export function TravelTimes({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['places-travel'], queryFn: () => fetchApi<Travel>('/api/places/travel') })
  const [add, setAdd] = useState({ a: '', b: '', minutes: '60' })
  const save = useMutation({
    mutationFn: (pairs: Travel['pairs']) => fetchApi('/api/places/travel', { method: 'PUT', body: JSON.stringify({ pairs }) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['places-travel'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!data || data.places.length < 2) return null
  const name = (id: string) => data.places.find((p) => p.id === id)?.name ?? '—'
  const okAdd = add.a && add.b && add.a !== add.b && Number(add.minutes) > 0
  return (
    <details id="travel" className="rounded-xl border border-slate-200 bg-white p-3">
      <summary className="cursor-pointer text-sm font-bold text-slate-900">{L('Travel time between places', 'وقت السفر بين الأماكن')} <span className="text-xs font-normal text-slate-500">({data.pairs.length})</span></summary>
      <p className="mt-1 text-xs text-slate-500">{L('The groups calendar marks a clash when an instructor’s sessions overlap, or are too close to travel between two places.', 'تقويم الجروبات بيعلّم «تعارض» لما حصص المدرب تتداخل، أو تبقى قريبة أوي من بعض ومايلحقش يسافر بين مكانين.')}</p>
      <ul className="mt-2 space-y-1">
        {data.pairs.map((p, i) => (
          <li key={`${p.a}-${p.b}`} className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-sm">
            <span>{name(p.a)} ↔ {name(p.b)}: <b className="tabular-nums">{p.minutes}</b> {L('min', 'دقيقة')}</span>
            {canEdit && <button type="button" aria-label={L('Remove', 'شيل')} disabled={save.isPending} onClick={() => save.mutate(data.pairs.filter((_, j) => j !== i))} className="rounded-md p-1.5 text-slate-500 hover:bg-slate-200"><Trash2 className="h-4 w-4" /></button>}
          </li>
        ))}
      </ul>
      {canEdit && (
        <div className="mt-2 flex flex-wrap items-end gap-2">
          {(['a', 'b'] as const).map((k) => (
            <select key={k} aria-label={k === 'a' ? L('From', 'من') : L('To', 'إلى')} className="h-9 rounded-md border border-slate-300 bg-white px-2 text-sm" value={add[k]} onChange={(e) => setAdd({ ...add, [k]: e.target.value })}>
              <option value="">{k === 'a' ? L('From…', 'من…') : L('To…', 'إلى…')}</option>
              {data.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </select>
          ))}
          <Input aria-label={L('Minutes', 'دقايق')} type="number" min={1} max={600} className="h-9 w-24" value={add.minutes} onChange={(e) => setAdd({ ...add, minutes: e.target.value })} />
          <Button size="sm" className="h-9" disabled={!okAdd || save.isPending} onClick={() => save.mutate([...data.pairs.filter((p) => !((p.a === add.a && p.b === add.b) || (p.a === add.b && p.b === add.a))), { a: add.a, b: add.b, minutes: Number(add.minutes) }], { onSuccess: () => setAdd({ a: '', b: '', minutes: '60' }) })}><Plus className="me-1 h-4 w-4" />{L('Add', 'ضيف')}</Button>
        </div>
      )}
    </details>
  )
}
