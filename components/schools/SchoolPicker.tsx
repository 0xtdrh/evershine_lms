'use client'

/**
 * 9-ج (owner 28-29/11): the student's school.
 * Staff: search the list (by city), or add a new school (name + city) at once.
 * Family, «list» mode: pick from the list (by city); a school not there is written with its city and waits for staff review.
 * Family, «text» mode: just type the school name (no list); staff link the names later.
 */

import { useEffect, useState } from 'react'
import { useMutation, useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Check, Loader2, School as SchoolIcon } from 'lucide-react'

interface Opt { id: string; name: string; area: string | null; city?: string | null }
interface Cfg { familyMode: 'LIST' | 'TEXT'; cities: { city: string; schools: number }[] }

export function SchoolPicker({ studentId, current, grade, staff, onSaved, autoFocus = false }: { studentId: string; current: string | null; grade?: string | null; staff: boolean; onSaved?: (name: string | null) => void; autoFocus?: boolean }) {
  const { data: cfg } = useQuery({ queryKey: ['school-settings'], queryFn: () => fetchApi<Cfg>('/api/schools/settings'), staleTime: 300_000 })
  const textMode = !staff && cfg?.familyMode === 'TEXT'
  const [city, setCity] = useState('')
  const [q, setQ] = useState('')
  const [debounced, setDebounced] = useState('')
  const [writing, setWriting] = useState(false)
  const [newCity, setNewCity] = useState('')
  const [g, setG] = useState(grade ?? '')
  useEffect(() => { const t = setTimeout(() => setDebounced(q.trim()), 250); return () => clearTimeout(t) }, [q])
  const { data, isFetching } = useQuery({
    queryKey: ['school-pick', debounced, city], enabled: !textMode && (debounced.length >= 2 || !!city),
    queryFn: () => fetchApi<Opt[]>(`/api/schools?q=${encodeURIComponent(debounced)}${city ? `&city=${encodeURIComponent(city)}` : ''}`),
  })
  const save = useMutation({
    mutationFn: (body: { schoolId?: string; newName?: string; newCity?: string }) => fetchApi<{ schoolId: string | null; name: string | null }>(`/api/students/${studentId}/school`, { method: 'PUT', body: JSON.stringify({ ...body, grade: g || null }) }),
    onSuccess: (r) => {
      notify.success(r.schoolId || textMode ? L('Saved', 'اتحفظ') : L('Saved — the branch will review it and add it to the list', 'اتحفظ — الفرع هيراجعها ويضيفها للقايمة'))
      setQ(''); setWriting(false); onSaved?.(r.name)
    },
    onError: (e: Error) => notify.error(e.message),
  })
  const opts = (data ?? []).slice(0, 8)
  const cities = cfg?.cities ?? []

  if (textMode) {
    return (
      <div className="space-y-2 text-sm">
        <p className="flex items-center gap-2 text-slate-700"><SchoolIcon className="h-4 w-4 text-[#1E7FA0]" aria-hidden /> {current ? <><span className="text-slate-500">{L('School:', 'المدرسة:')}</span> <b>{current}</b></> : <span className="text-slate-500">{L('No school written yet', 'لسه مفيش مدرسة')}</span>}</p>
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Write the school name', 'اكتب اسم المدرسة')} className="h-11" autoFocus={autoFocus} maxLength={160} />
        <Input value={g} onChange={(e) => setG(e.target.value)} placeholder={L('School year (e.g. grade 4)', 'السنة الدراسية (مثلاً رابعة ابتدائي)')} className="h-10" maxLength={80} />
        <Button className="min-h-11 w-full" disabled={save.isPending || (q.trim().length < 2 && g === (grade ?? ''))} onClick={() => save.mutate(q.trim().length >= 2 ? { newName: q.trim() } : {})}>{L('Save', 'حفظ')}</Button>
      </div>
    )
  }

  return (
    <div className="space-y-2 text-sm">
      <p className="flex items-center gap-2 text-slate-700"><SchoolIcon className="h-4 w-4 text-[#1E7FA0]" aria-hidden /> {current ? <><span className="text-slate-500">{L('School:', 'المدرسة:')}</span> <b>{current}</b></> : <span className="text-slate-500">{L('No school chosen yet', 'لسه مفيش مدرسة')}</span>}</p>
      {cities.length > 0 && (
        <select className="h-10 w-full rounded-lg border px-2" value={city} onChange={(e) => setCity(e.target.value)} aria-label={L('City', 'المدينة')}>
          <option value="">{L('All cities', 'كل المدن')}</option>
          {cities.map((c) => <option key={c.city} value={c.city}>{c.city}</option>)}
        </select>
      )}
      {/* S898: the school year comes BEFORE the search — tapping a school saves at once, with this year */}
      <Input value={g} onChange={(e) => setG(e.target.value)} onBlur={() => { if ((grade ?? '') !== g && current) save.mutate({}) }} placeholder={L('School year (e.g. grade 4)', 'السنة الدراسية (مثلاً رابعة ابتدائي)')} className="h-10" maxLength={80} />
      <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('Search the school name…', 'دوّر على اسم المدرسة…')} className="h-11" aria-label={L('School', 'المدرسة')} autoFocus={autoFocus} />
      {(debounced.length >= 2 || city) && (
        <div className="space-y-1">
          {isFetching && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
          {opts.map((o) => (
            <button key={o.id} type="button" disabled={save.isPending} onClick={() => save.mutate({ schoolId: o.id })} className="flex min-h-11 w-full items-center justify-between gap-2 rounded-xl border border-slate-200 px-3 text-start hover:bg-slate-50">
              <span><span className="font-medium text-slate-900">{o.name}</span>{o.city || o.area ? <span className="text-xs text-slate-500"> · {[o.city, o.area].filter(Boolean).join(' · ')}</span> : null}</span>
              {current === o.name && <Check className="h-4 w-4 text-emerald-600" />}
            </button>
          ))}
          {!isFetching && !opts.length && debounced.length >= 2 && <p className="text-xs text-slate-500">{L('Not found on the list.', 'مش لاقيينها في القايمة.')}</p>}
        </div>
      )}
      {/* a school not on the list: name + city (staff add it at once; a family's waits for review) */}
      {!writing ? (
        <button type="button" onClick={() => { setWriting(true); setNewCity(city) }} className="text-xs font-medium text-[#1E7FA0] underline">{L('The school is not on the list', 'المدرسة مش في القايمة')}</button>
      ) : (
        <div className="space-y-2 rounded-xl border border-dashed border-slate-300 p-2">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={L('School name', 'اسم المدرسة')} className="h-10" maxLength={160} />
          <Input value={newCity} onChange={(e) => setNewCity(e.target.value)} placeholder={L('City', 'المدينة')} className="h-10" maxLength={80} list="school-cities" />
          <datalist id="school-cities">{cities.map((c) => <option key={c.city} value={c.city} />)}</datalist>
          <Button className="min-h-10 w-full" disabled={save.isPending || q.trim().length < 2 || (!staff && newCity.trim().length < 2)} onClick={() => save.mutate({ newName: q.trim(), newCity: newCity.trim() })}>
            {staff ? L('Add it to the list', 'ضيفها للقايمة') : L('Send it for review', 'ابعتها للمراجعة')}
          </Button>
        </div>
      )}
    </div>
  )
}
