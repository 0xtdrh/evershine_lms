'use client'

/**
 * 9-ج (owner 28/11): the schools our students come from. Tabs: the list (add, edit, stop, merge duplicates), «written but not
 * linked» (names families / admission forms typed → make them schools in one tap), and the stats (students per school and
 * branch, new students per month, schools with nobody yet — for marketing and partnerships).
 */

import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { SCHOOL_TYPES, TYPE_LABEL, type SchoolType } from '@/lib/schools/rules'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ask } from '@/components/ui/confirm-dialog'
import { School as SchoolIcon } from 'lucide-react'

interface Row { id: string; name: string; city: string | null; area: string | null; type: SchoolType; isActive: boolean; students: number }
interface Cfg { familyMode: 'LIST' | 'TEXT'; cities: { city: string; schools: number }[] }
interface Unlinked { name: string; key: string; city: string | null; count: number; spellings: string[]; match: { id: string; name: string } | null }
interface Stats {
  totalActive: number; none: number; nonePct: number; rest: number; restPct: number
  /** every school with an active student (head = the top 10 only) */
  schoolCount?: number
  head: { schoolId: string; name: string; type: SchoolType; area: string | null; count: number; pct: number; places: { place: string; count: number }[] }[]
  newByMonth: { month: string; count: number }[]
  empty: { id: string; name: string; area: string | null; type: SchoolType }[]
}
const T = (t: SchoolType) => L(TYPE_LABEL[t].en, TYPE_LABEL[t].ar)

function TypeSelect({ value, onChange, disabled }: { value: SchoolType; onChange: (t: SchoolType) => void; disabled?: boolean }) {
  return <select className="h-9 rounded-lg border px-2 text-sm" value={value} disabled={disabled} onChange={(e) => onChange(e.target.value as SchoolType)}>{SCHOOL_TYPES.map((t) => <option key={t} value={t}>{T(t)}</option>)}</select>
}

function ListTab({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const [q, setQ] = useState('')
  const [n, setN] = useState({ name: '', city: '', area: '', type: 'OTHER' as SchoolType })
  const [city, setCity] = useState('')
  const { data: cfg } = useQuery({ queryKey: ['school-settings'], queryFn: () => fetchApi<Cfg>('/api/schools/settings') })
  const [editing, setEditing] = useState<{ id: string; name: string } | null>(null)
  const { data, isLoading } = useQuery({ queryKey: ['schools', q, city], queryFn: () => fetchApi<Row[]>(`/api/schools?all=1${q ? `&q=${encodeURIComponent(q)}` : ''}${city ? `&city=${encodeURIComponent(city)}` : ''}`) })
  const refresh = () => qc.invalidateQueries({ queryKey: ['schools'] })
  const add = useMutation({ mutationFn: () => fetchApi('/api/schools', { method: 'POST', body: JSON.stringify(n) }), onSuccess: () => { notify.success(L('Added', 'اتضافت')); setN({ name: '', city: n.city, area: '', type: 'OTHER' }); refresh(); qc.invalidateQueries({ queryKey: ['school-settings'] }) }, onError: (e: Error) => notify.error(e.message) })
  const patch = useMutation({ mutationFn: (b: { id: string; body: Record<string, unknown> }) => fetchApi(`/api/schools/${b.id}`, { method: 'PATCH', body: JSON.stringify(b.body) }), onSuccess: refresh, onError: (e: Error) => notify.error(e.message) })
  const merge = useMutation({ mutationFn: (b: { from: string; into: string }) => fetchApi<{ moved: number }>(`/api/schools/${b.from}`, { method: 'POST', body: JSON.stringify({ intoId: b.into }) }), onSuccess: (r) => { notify.success(L(`Merged — ${r.moved} student(s) moved`, `اتدمجت — اتنقل ${arCount(r.moved, AR_NOUN.student)}`)); refresh() }, onError: (e: Error) => notify.error(e.message) })
  return (
    <div className="space-y-4">
      {canEdit && (
        <Card><CardContent className="grid grid-cols-2 items-end gap-2 pt-4 sm:flex sm:flex-wrap">
          <label className="col-span-2 block space-y-1 text-xs sm:min-w-0 sm:flex-1"><span className="block">{L('School name', 'اسم المدرسة')}</span><Input value={n.name} onChange={(e) => setN({ ...n, name: e.target.value })} /></label>
          <label className="block space-y-1 text-xs sm:w-40"><span className="block">{L('City', 'المدينة')}</span><Input value={n.city} list="schools-city-list" onChange={(e) => setN({ ...n, city: e.target.value })} /></label>
          <label className="block space-y-1 text-xs sm:w-40"><span className="block">{L('Area', 'المنطقة')}</span><Input value={n.area} onChange={(e) => setN({ ...n, area: e.target.value })} /></label>
          <datalist id="schools-city-list">{(cfg?.cities ?? []).map((c) => <option key={c.city} value={c.city} />)}</datalist>
          <TypeSelect value={n.type} onChange={(t) => setN({ ...n, type: t })} />
          <Button className="col-span-2 sm:col-span-1" disabled={n.name.trim().length < 2 || add.isPending} onClick={() => add.mutate()}>{L('Add', 'ضيف')}</Button>
        </CardContent></Card>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Input placeholder={L('Search…', 'دوّر…')} value={q} onChange={(e) => setQ(e.target.value)} className="max-w-sm" />
        {/* owner 29/11: the schools by city */}
        {(cfg?.cities?.length ?? 0) > 0 && (
          <div className="flex flex-wrap gap-1">
            <button type="button" onClick={() => setCity('')} className={`min-h-9 rounded-full border px-3 text-xs ${!city ? 'border-[#1E7FA0] bg-sky-50 text-[#0B3A5B]' : 'border-slate-200'}`}>{L('All', 'الكل')}</button>
            {cfg!.cities.map((c) => <button key={c.city} type="button" onClick={() => setCity(c.city)} className={`min-h-9 rounded-full border px-3 text-xs ${city === c.city ? 'border-[#1E7FA0] bg-sky-50 text-[#0B3A5B]' : 'border-slate-200'}`}>{c.city} ({c.schools})</button>)}
          </div>
        )}
      </div>
      {isLoading ? <PageSkeleton variant="list" title={false} /> : !data?.length ? <p className="rounded-xl border border-dashed p-6 text-center text-sm text-slate-500">{L('No schools yet.', 'لسه مفيش مدارس.')}</p> : (
        <div className="space-y-2">
          {data.map((r) => (
            <div key={r.id} className={`flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3 text-sm ${r.isActive ? '' : 'opacity-60'}`}>
              <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
                <p className="font-semibold text-slate-900">{r.name}</p>
                <p className="text-xs text-slate-500">{T(r.type)}{r.city ? ` · ${r.city}` : ` · ${L('no city', 'من غير مدينة')}`}{r.area ? ` · ${r.area}` : ''} · {L(`${r.students} active student(s)`, `شغّالين: ${arCount(r.students, AR_NOUN.student)}`)}</p>
              </div>
              {canEdit && (
                <>
                  <TypeSelect value={r.type} onChange={(t) => patch.mutate({ id: r.id, body: { type: t } })} />
                  <Input className="h-9 w-28" defaultValue={r.city ?? ''} placeholder={L('City', 'المدينة')} list="schools-city-list" onBlur={(e) => { if ((r.city ?? '') !== e.target.value.trim()) patch.mutate({ id: r.id, body: { city: e.target.value.trim() || null } }) }} />
                  {editing?.id === r.id ? (
                    <span className="flex items-center gap-1">
                      <Input className="h-9 w-48" autoFocus value={editing.name} onChange={(e) => setEditing({ id: r.id, name: e.target.value })} />
                      <Button size="sm" disabled={editing.name.trim().length < 2} onClick={() => { patch.mutate({ id: r.id, body: { name: editing.name } }); setEditing(null) }}>{L('Save', 'حفظ')}</Button>
                      <Button size="sm" variant="ghost" onClick={() => setEditing(null)}>{L('Cancel', 'إلغاء')}</Button>
                    </span>
                  ) : <Button size="sm" variant="ghost" onClick={() => setEditing({ id: r.id, name: r.name })}>{L('Rename', 'غيّر الاسم')}</Button>}
                  <select className="h-9 max-w-40 rounded-lg border px-2 text-xs" value="" onChange={async (e) => { const into = e.target.value; const target = data.find((x) => x.id === into); if (into && (await ask(L(`Merge «${r.name}» into «${target?.name}»? Its students move there.`, `تدمج «${r.name}» في «${target?.name}»؟ طلابها هيتنقلوا ليها.`)))) merge.mutate({ from: r.id, into }) }}>
                    <option value="">{L('Merge into…', 'ادمجها في…')}</option>
                    {data.filter((x) => x.id !== r.id).map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
                  </select>
                  <Button disabled={patch.isPending} size="sm" variant="ghost" onClick={() => patch.mutate({ id: r.id, body: { isActive: !r.isActive } })}>{r.isActive ? L('Hide', 'اخفيها') : L('Show', 'اظهرها')}</Button>
                </>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

function UnlinkedTab({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useQuery({ queryKey: ['schools-unlinked'], queryFn: () => fetchApi<Unlinked[]>('/api/schools/unlinked') })
  const [types, setTypes] = useState<Record<string, SchoolType>>({})
  const link = useMutation({
    mutationFn: (u: Unlinked) => fetchApi<{ linked: number }>('/api/schools/unlinked', { method: 'POST', body: JSON.stringify({ name: u.match?.name ?? u.name, type: types[u.key] ?? 'OTHER', city: u.city }) }),
    onSuccess: (r) => { notify.success(L(`Linked ${r.linked} student(s)`, `اتربط ${arCount(r.linked, AR_NOUN.student)}`)); qc.invalidateQueries({ queryKey: ['schools-unlinked'] }); qc.invalidateQueries({ queryKey: ['schools'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading) return <PageSkeleton variant="list" title={false} />
  if (!data?.length) return <p className="rounded-xl border border-dashed p-6 text-center text-sm text-emerald-700">{L('Every written school name is linked.', 'كل أسامي المدارس المكتوبة متربطة.')}</p>
  return (
    <div className="space-y-2">
      <p className="text-sm text-slate-600">{L('School names typed on admission forms or by families, not linked to the list yet. Same school in different spellings is grouped.', 'أسامي مدارس اتكتبت في استمارات التسجيل أو من الأهالي ولسه مش متربطة بالقايمة. نفس المدرسة بكتابات مختلفة متجمّعة.')}</p>
      {data.map((u) => (
        <div key={u.key} className="flex flex-wrap items-center gap-2 rounded-xl border bg-white p-3 text-sm">
          <div className="min-w-0 flex-1">
            <p className="font-semibold text-slate-900">{u.name}</p>
            <p className="text-xs text-slate-500">{u.city ? `${u.city} · ` : ''}{L(`${u.count} student(s)`, arCount(u.count, AR_NOUN.student))}{u.spellings.length > 1 ? ` · ${u.spellings.join(' / ')}` : ''}{u.match ? ` · ${L('matches', 'زي')} «${u.match.name}»` : ''}</p>
          </div>
          {canEdit && (
            <>
              {!u.match && <TypeSelect value={types[u.key] ?? 'OTHER'} onChange={(t) => setTypes({ ...types, [u.key]: t })} />}
              <Button size="sm" disabled={link.isPending} onClick={() => link.mutate(u)}>{u.match ? L('Link to it', 'اربطهم بيها') : L('Make it a school and link', 'اعملها مدرسة واربطهم')}</Button>
            </>
          )}
        </div>
      ))}
    </div>
  )
}

function StatsTab() {
  const [months, setMonths] = useState(6)
  const [city, setCity] = useState('')
  const { data: cfg } = useQuery({ queryKey: ['school-settings'], queryFn: () => fetchApi<Cfg>('/api/schools/settings') })
  const { data } = useQuery({ queryKey: ['schools-stats', months, city], queryFn: () => fetchApi<Stats>(`/api/schools/stats?months=${months}${city ? `&city=${encodeURIComponent(city)}` : ''}`) })
  if (!data) return <PageSkeleton variant="cards" rows={4} title={false} />
  const max = Math.max(1, ...data.newByMonth.map((m) => m.count))
  return (
    <div className="space-y-4">
      {(cfg?.cities?.length ?? 0) > 0 && (
        <select className="h-9 rounded-lg border px-2 text-sm" value={city} onChange={(e) => setCity(e.target.value)} aria-label={L('City', 'المدينة')}>
          <option value="">{L('All cities', 'كل المدن')}</option>
          {cfg!.cities.map((c) => <option key={c.city} value={c.city}>{c.city}</option>)}
        </select>
      )}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[[String(data.totalActive), L('Active students', 'طلاب شغّالين')], [String(data.schoolCount ?? data.head.length), L('Schools with students', 'مدارس فيها طلاب')], [`${data.nonePct}%`, L(`No school (${data.none})`, `من غير مدرسة (${data.none})`)], [String(data.empty.length), L('Schools with nobody yet', 'مدارس مفيش منها حد')]].map(([v, t]) => (
          <div key={t} className="rounded-xl bg-slate-100 p-3 text-center"><p className="text-2xl font-bold text-slate-900">{v}</p><p className="text-xs text-slate-600">{t}</p></div>
        ))}
      </div>
      <Card><CardHeader className="pb-2"><CardTitle className="text-base">{L('Top schools', 'أكتر المدارس')}</CardTitle></CardHeader><CardContent className="space-y-2 text-sm">
        {!data.head.length ? <p className="text-slate-500">—</p> : data.head.map((h) => (
          <div key={h.schoolId} className="space-y-1">
            <div className="flex justify-between"><span className="font-medium">{h.name} <span className="text-xs text-slate-500">· {T(h.type)}{h.area ? ` · ${h.area}` : ''}</span></span><b>{h.count} · {h.pct}%</b></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-2 rounded-full bg-[#1E7FA0]" style={{ width: `${h.pct}%` }} /></div>
            {h.places.length > 1 && <p className="text-xs text-slate-500">{h.places.map((p) => `${p.place}: ${p.count}`).join(' · ')}</p>}
          </div>
        ))}
        {data.rest > 0 && <p className="text-xs text-slate-500">{L(`Other schools: ${data.rest} (${data.restPct}%)`, `مدارس تانية: ${data.rest} (${data.restPct}%)`)}</p>}
      </CardContent></Card>
      <Card><CardHeader className="pb-2"><CardTitle className="flex items-center justify-between text-base">{L('New students with a school, per month', 'طلاب جداد ليهم مدرسة، كل شهر')}
        <select className="h-8 rounded-lg border px-2 text-xs font-normal" value={months} onChange={(e) => setMonths(Number(e.target.value))}>{[3, 6, 12].map((m) => <option key={m} value={m}>{L(`${m} months`, arCount(m, AR_NOUN.month))}</option>)}</select></CardTitle></CardHeader>
        <CardContent className="flex h-32 items-end gap-2">
          {data.newByMonth.map((m) => (
            <div key={m.month} className="flex flex-1 flex-col items-center gap-1">
              <span className="text-xs font-semibold text-slate-700">{m.count}</span>
              <div className="w-full rounded-t bg-[#3CC4DA]" style={{ height: `${Math.max(4, (m.count / max) * 80)}px` }} />
              <span className="text-[10px] text-slate-500" dir="ltr">{m.month.slice(5)}</span>
            </div>
          ))}
        </CardContent></Card>
      {data.empty.length > 0 && (
        <Card><CardHeader className="pb-2"><CardTitle className="text-base">{L('Schools with nobody yet (for marketing / partnerships)', 'مدارس مفيش منها حد (للتسويق والشراكات)')}</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap gap-2 text-xs">{data.empty.map((e) => <span key={e.id} className="rounded-full border px-2 py-1">{e.name}{e.area ? ` · ${e.area}` : ''}</span>)}</CardContent></Card>
      )}
    </div>
  )
}

function SettingsTab() {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['school-settings'], queryFn: () => fetchApi<Cfg>('/api/schools/settings') })
  const save = useMutation({ mutationFn: (familyMode: 'LIST' | 'TEXT') => fetchApi('/api/schools/settings', { method: 'PUT', body: JSON.stringify({ familyMode }) }), onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['school-settings'] }) }, onError: (e: Error) => notify.error(e.message) })
  if (!data) return <PageSkeleton variant="form" rows={2} title={false} />
  const opt = (v: 'LIST' | 'TEXT', title: string, body: string) => (
    <label className={`flex cursor-pointer gap-3 rounded-xl border p-3 ${data.familyMode === v ? 'border-[#1E7FA0] bg-sky-50' : 'border-slate-200'}`}>
      <input type="radio" name="familyMode" checked={data.familyMode === v} onChange={() => save.mutate(v)} className="mt-1" />
      <span><span className="block text-sm font-semibold text-slate-900">{title}</span><span className="block text-xs text-slate-600">{body}</span></span>
    </label>
  )
  return (
    <Card><CardContent className="space-y-3 pt-4">
      <p className="text-sm font-semibold text-slate-800">{L('How families give their child\'s school', 'ولي الأمر بيكتب مدرسة ابنه إزاي')}</p>
      {opt('LIST', L('From the list', 'من القايمة'), L('The family picks from the list (by city). A school not there is written with its city and appears under «Written, not linked» for you to review and add.', 'ولي الأمر يختار من القايمة (حسب المدينة). ولو المدرسة مش موجودة يكتب اسمها ومدينتها، وتظهر عندك في «مكتوبة ومش متربطة» تراجعها وتضيفها.'))}
      {opt('TEXT', L('Free writing', 'كتابة'), L('The family just types the school name, no list. You link the names to the list later from «Written, not linked».', 'ولي الأمر يكتب اسم المدرسة على طول من غير اختيار. وانت تربط الأسامي بالقايمة بعدين من «مكتوبة ومش متربطة».'))}
    </CardContent></Card>
  )
}

export default function SchoolsPage() {
  const { dir } = useI18n()
  const [tab, setTab] = useUrlTab()
  const { can, ready } = useMyPermissions()
  if (!ready) return null
  if (!can('students', 'read')) return <AccessDenied title={L('Schools', 'المدارس')} message={L('You do not have access to students.', 'مش عندك صلاحية للطلاب.')} />
  const canEdit = can('students', 'update')
  return (
    <div className="space-y-4" dir={dir}>
      <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><SchoolIcon className="h-7 w-7 text-[#1E7FA0]" /> {L("Students' schools", 'مدارس الطلاب')}</h1>
      <Tabs value={tab ?? 'list'} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start gap-1">
          <TabsTrigger value="list">{L('Schools', 'المدارس')}</TabsTrigger>
          <TabsTrigger value="unlinked">{L('Written, not linked', 'مكتوبة ومش متربطة')}</TabsTrigger>
          <TabsTrigger value="stats">{L('Stats', 'الإحصائيات')}</TabsTrigger>
          {canEdit && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="list" className="mt-4"><ListTab canEdit={canEdit} /></TabsContent>
        <TabsContent value="unlinked" className="mt-4"><UnlinkedTab canEdit={canEdit} /></TabsContent>
        <TabsContent value="stats" className="mt-4"><StatsTab /></TabsContent>
        {canEdit && <TabsContent value="settings" className="mt-4"><SettingsTab /></TabsContent>}
      </Tabs>
    </div>
  )
}
