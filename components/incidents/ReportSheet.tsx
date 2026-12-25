'use client'

/** S547: «something happened» — the short report, made for a phone in the classroom. The same tap twice makes one report. */
import { useEffect, useRef, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { Button } from '@/components/ui/button'
import { DateInput } from '@/components/ui/date-input'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { KINDS, KIND_TEXT, SEVERITIES, SEVERITY_TEXT, type Kind, type Severity } from '@/lib/incidents/rules'

interface Options { groups: { id: string; name: string; place: string }[]; places: { id: string; name: string }[] }
interface Kid { id: string; name: string }
const box = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'
const lab = 'block space-y-1 text-xs font-medium text-slate-600'
const nowTime = () => new Date().toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', timeZone: 'Africa/Cairo' })
const key = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 12)}`
const blank = (kind: Kind | '' = '', groupId = '') => ({ kind, severity: 'LIGHT' as Severity, groupId, campusId: '', date: cairoToday(), time: nowTime(), whereText: '', text: '', witnesses: '', action: '', thing: '', told: false, kids: [] as Kid[], clientKey: key() })

/** This form was already saved with other words: the id of that report. */
const firstOf = (e: unknown) => (e instanceof ApiError && e.code === 'ALREADY_REPORTED' ? e.fieldErrors.find((x) => x.field === 'id')?.message : undefined)

export function ReportSheet({ open, onClose, onSent, groupId, kind }: { open: boolean; onClose: () => void; onSent: (id: string) => void; groupId?: string; kind?: string }) {
  const qc = useQueryClient()
  const [v, setV] = useState(() => blank())
  const [name, setName] = useState('')
  const [more, setMore] = useState(false)
  // a tap outside the window must not lose a half-written report: the same door opens it again as it was, until it is sent
  const kept = useRef(''), door = `${groupId ?? ''}|${kind ?? ''}`
  useEffect(() => { if (open && !(kept.current === door && v.text.trim())) { kept.current = door; setV(blank(KINDS.includes(kind as Kind) ? (kind as Kind) : '', groupId ?? '')); setName(''); setMore(false) } }, [open, groupId, kind]) // eslint-disable-line react-hooks/exhaustive-deps
  const { data: opt } = useQuery({ queryKey: ['incident-options'], queryFn: () => fetchApi<Options>('/api/incidents/options'), enabled: open, staleTime: 60_000 })
  const { data: group } = useQuery({ queryKey: ['incident-options', v.groupId], queryFn: () => fetchApi<{ students: Kid[] }>(`/api/incidents/options?groupId=${v.groupId}`), enabled: open && !!v.groupId })
  const { data: found } = useQuery({ queryKey: ['incident-options', 'name', name], queryFn: () => fetchApi<{ students: Kid[] }>(`/api/incidents/options?name=${encodeURIComponent(name)}`), enabled: open && !v.groupId && name.trim().length >= 2 })
  const send = useMutation({
    mutationFn: () => fetchApi<{ id: string }>('/api/incidents', { method: 'POST', body: JSON.stringify({ kind: v.kind, severity: v.severity, classSectionId: v.groupId || null, campusId: v.groupId ? null : v.campusId || null, date: v.date, time: v.time, whereText: v.whereText || null, text: v.text, witnesses: v.witnesses || null, action: v.action || null, thing: v.thing || null, studentIds: v.kids.map((k) => k.id), toldInPerson: v.told && v.kids.length > 0, clientKey: v.clientKey }) }),
    onSuccess: (r) => { kept.current = ''; notify.success(L('Reported — the manager knows', 'اتبلّغ — والمدير عرف')); void qc.invalidateQueries({ queryKey: ['incidents'] }); onSent(r.id) },
    onError: (e: Error) => { if (!firstOf(e)) notify.error(e.message) },
  })
  const first = firstOf(send.error), { reset: forget } = send
  useEffect(() => { if (open) forget() }, [open, forget])
  const pool = v.groupId ? group?.students ?? [] : (found?.students ?? []).filter((s) => !v.kids.some((k) => k.id === s.id))
  const flip = (k: Kid) => setV((x) => ({ ...x, kids: x.kids.some((y) => y.id === k.id) ? x.kids.filter((y) => y.id !== k.id) : [...x.kids, k] }))
  const chip = (on: boolean) => `min-h-11 rounded-xl border px-3 text-sm font-medium transition active:scale-[0.97] ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-700'}`
  const ready = !!v.kind && (v.groupId || v.campusId) && v.text.trim().length >= 5 && (v.kind !== 'BROKEN' || v.thing.trim()) && !!v.date && !!v.time
  const missing = !v.kind ? L('Choose what kind it is.', 'اختار النوع.') : !v.groupId && !v.campusId ? L('Choose the group or the place.', 'اختار الجروب أو المكان.') : v.kind === 'BROKEN' && !v.thing.trim() ? L('Write what broke.', 'اكتب إيه اللي اتكسر.') : v.text.trim().length < 5 ? L('Write what happened.', 'اكتب إيه اللي حصل.') : ''
  return (
    <BottomSheet open={open} onClose={onClose} title={L('Something happened', 'حاجة حصلت')} wide>
      <form className="space-y-3.5" data-testid="incident-form" onSubmit={(e) => { e.preventDefault(); if (ready) send.mutate() }}>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3" role="group" aria-label={L('What kind', 'النوع')}>
          {KINDS.map((k) => <button key={k} type="button" aria-pressed={v.kind === k} onClick={() => setV({ ...v, kind: k })} className={chip(v.kind === k)}>{KIND_TEXT[k].icon} {L(KIND_TEXT[k].en, KIND_TEXT[k].ar)}</button>)}
        </div>
        <div>
          <p className="mb-1 text-xs font-medium text-slate-600">{L('How bad', 'الدرجة')}</p>
          <div className="grid grid-cols-3 gap-2" role="group">{SEVERITIES.map((s) => <button key={s} type="button" aria-pressed={v.severity === s} onClick={() => setV({ ...v, severity: s })} className={`min-h-11 rounded-xl border px-2 text-sm font-medium ${v.severity === s ? (s === 'SERIOUS' ? 'border-rose-600 bg-rose-600 text-white' : s === 'MEDIUM' ? 'border-amber-500 bg-amber-500 text-white' : 'border-emerald-600 bg-emerald-600 text-white') : 'border-slate-200 bg-white text-slate-700'}`}>{L(SEVERITY_TEXT[s].en, SEVERITY_TEXT[s].ar)}</button>)}</div>
          {v.severity === 'SERIOUS' && <p className="mt-1.5 rounded-xl bg-rose-50 p-2.5 text-sm font-medium text-rose-900">{L('Call the branch manager now, then finish the report.', 'كلّم مدير الفرع دلوقتي، وبعدين كمّل البلاغ.')}</p>}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <label className={lab}><span>{L('Group', 'الجروب')}</span><select className={box} value={v.groupId} onChange={(e) => setV({ ...v, groupId: e.target.value, kids: [] })}><option value="">{L('Not in a session', 'مش في حصة')}</option>{opt?.groups.map((g) => <option key={g.id} value={g.id}>{g.name}{g.place ? ` — ${g.place}` : ''}</option>)}</select></label>
          {!v.groupId && <label className={lab}><span>{L('Place', 'المكان')}</span><select className={box} value={v.campusId} onChange={(e) => setV({ ...v, campusId: e.target.value })}><option value="">{L('Choose', 'اختار')}</option>{opt?.places.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
          <div className="grid grid-cols-2 gap-2"><label className={lab}><span>{L('Day', 'اليوم')}</span><DateInput className="h-11" max={cairoToday()} value={v.date} onChange={(e) => setV({ ...v, date: e.target.value })} /></label><label className={lab}><span>{L('Time', 'الساعة')}</span><input type="time" className={box} value={v.time} onChange={(e) => setV({ ...v, time: e.target.value })} /></label></div>
        </div>
        <div className="space-y-1.5">
          <p className="text-xs font-medium text-slate-600">{L('Children in it (if any)', 'الأطفال اللي في الموضوع (لو فيه)')}</p>
          {!v.groupId && <Input className="h-11" placeholder={L('Type a name…', 'اكتب الاسم…')} aria-label={L('Child name', 'اسم الطفل')} value={name} onChange={(e) => setName(e.target.value)} />}
          <div className="flex flex-wrap gap-2">
            {!v.groupId && v.kids.map((k) => <button key={k.id} type="button" onClick={() => flip(k)} className={chip(true)}>{k.name} ✕</button>)}
            {pool.map((k) => <button key={k.id} type="button" aria-pressed={v.kids.some((x) => x.id === k.id)} onClick={() => { flip(k); if (!v.groupId) setName('') }} className={chip(v.kids.some((x) => x.id === k.id))}>{k.name}</button>)}
            {v.groupId && group && !pool.length && <p className="text-sm text-slate-500">{L('No names in this group: write what happened without names.', 'الجروب ده مفيهوش أسماء: اكتب اللي حصل من غير أسماء.')}</p>}
          </div>
        </div>
        {v.kind === 'BROKEN' && <label className={lab}><span>{L('What broke?', 'إيه اللي اتكسر؟')}</span><Input className="h-11" value={v.thing} onChange={(e) => setV({ ...v, thing: e.target.value })} /></label>}
        <label className={lab}><span>{L('What happened? (what you saw, no guessing)', 'إيه اللي حصل؟ (اللي شفته بس، من غير تخمين)')}</span><Textarea rows={3} dir="auto" value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} /></label>
        <label className={lab}><span>{L('What did you do at once?', 'عملت إيه ساعتها؟')}</span><Textarea rows={2} dir="auto" value={v.action} onChange={(e) => setV({ ...v, action: e.target.value })} /></label>
        {v.kids.length > 0 && <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={v.told} onChange={(e) => setV({ ...v, told: e.target.checked })} />{L('I told the family face to face', 'قلت لأهله وش لوش')}</label>}
        {more ? <div className="grid gap-2 sm:grid-cols-2"><label className={lab}><span>{L('Where exactly', 'فين بالظبط')}</span><Input className="h-11" value={v.whereText} onChange={(e) => setV({ ...v, whereText: e.target.value })} /></label><label className={lab}><span>{L('Who else saw it', 'مين كمان شافها')}</span><Input className="h-11" value={v.witnesses} onChange={(e) => setV({ ...v, witnesses: e.target.value })} /></label></div>
          : <button type="button" className="min-h-11 text-sm font-medium text-indigo-700" onClick={() => setMore(true)}>{L('+ Where, and who saw it', '+ فين، ومين شافها')}</button>}
<<<<<<< HEAD
        {missing && <p className="text-center text-xs text-slate-500">{missing}</p>}
=======
        {first && <div role="alert" className="space-y-2 rounded-xl bg-amber-50 p-3 text-sm text-amber-900">
          <p>{send.error!.message}</p>
          {/* a new tab: what is written here stays until it is copied there */}
          <a href={`/dashboard/incidents?id=${encodeURIComponent(first)}`} target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center rounded-xl border border-amber-300 bg-white px-4 font-medium">{L('Open the report', 'افتح البلاغ')}</a>
        </div>}
>>>>>>> claude/night-incident-same-key
        <Button type="submit" className="h-12 w-full text-base" disabled={!ready || send.isPending}>{send.isPending ? L('Sending…', 'بيتبعت…') : L('Send to the manager', 'ابعت للمدير')}</Button>
      </form>
    </BottomSheet>
  )
}
