'use client'

/**
 * Batch B (owner 5/12) — the instalment plans (Settings → Payments #installments): the company plan, and a level or a group
 * with its own plan (the most specific wins). Only groups that allow instalments use them.
 */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'

type Part = { percent: number; when: 'START' | 'MID' | 'DAYS'; days?: number }
type Plan = { parts: Part[] }
type S = { company: Plan; levels: Record<string, Plan>; groups: Record<string, Plan>; remindDaysBefore: number }

const WHEN: [Part['when'], string, string][] = [['START', 'At the start of the cycle', 'أول الدورة'], ['MID', 'Middle of the cycle', 'نص الدورة'], ['DAYS', 'Days after the start', 'بعد كام يوم من البداية']]
const sum = (p: Plan) => Math.round(p.parts.reduce((a, x) => a + (Number(x.percent) || 0), 0) * 100) / 100

function PlanEditor({ plan, onChange }: { plan: Plan; onChange: (p: Plan) => void }) {
  const set = (i: number, v: Partial<Part>) => onChange({ parts: plan.parts.map((x, n) => (n === i ? { ...x, ...v } : x)) })
  const total = sum(plan)
  return (
    <div className="space-y-2">
      {plan.parts.map((p, i) => (
        <div key={i} className="flex flex-wrap items-center gap-2 text-sm">
          <span className="w-16 text-slate-500">{L(`Part ${i + 1}`, `قسط ${i + 1}`)}</span>
          <input type="number" min={1} max={100} className="h-10 w-20 rounded-lg border border-slate-200 px-2" value={p.percent} onChange={(e) => set(i, { percent: Number(e.target.value) })} aria-label={L('Percent', 'النسبة')} />%
          <select className="h-10 rounded-lg border border-slate-200 px-2" value={p.when} onChange={(e) => set(i, { when: e.target.value as Part['when'] })}>
            {WHEN.map(([k, en, ar]) => <option key={k} value={k}>{L(en, ar)}</option>)}
          </select>
          {p.when === 'DAYS' && <input type="number" min={0} max={365} className="h-10 w-20 rounded-lg border border-slate-200 px-2" value={p.days ?? 0} onChange={(e) => set(i, { days: Number(e.target.value) })} aria-label={L('Days', 'أيام')} />}
          {plan.parts.length > 2 && <button type="button" onClick={() => onChange({ parts: plan.parts.filter((_, n) => n !== i) })} className="rounded p-2 text-rose-600" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button>}
        </div>
      ))}
      <div className="flex items-center gap-3 text-sm">
        {plan.parts.length < 6 && <button type="button" onClick={() => onChange({ parts: [...plan.parts, { percent: 0, when: 'DAYS', days: 14 }] })} className="inline-flex items-center gap-1 text-indigo-700"><Plus className="h-4 w-4" /> {L('Add a part', 'ضيف قسط')}</button>}
        <span className={total === 100 ? 'text-emerald-700' : 'text-rose-600'}>{L(`Total ${total}%`, `المجموع ${total}%`)}</span>
      </div>
    </div>
  )
}

export function InstallmentPlansCard({ canEdit }: { canEdit: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['installment-plans'], queryFn: () => fetchApi<S>('/api/installments/settings') })
  const { data: levels } = useQuery({ queryKey: ['levels-min'], queryFn: () => fetchApi<{ id: string; name: string; subject?: { name: string } | null }[] | { data: { id: string; name: string; subject?: { name: string } | null }[] }>('/api/levels').catch(() => []), retry: false })
  const { data: groups } = useQuery({ queryKey: ['groups-inst'], queryFn: () => fetchApi<{ id: string; className?: string; label?: string; campus?: { name: string } | null; installmentsAllowed?: boolean }[] | { data: { id: string; className?: string; label?: string; campus?: { name: string } | null; installmentsAllowed?: boolean }[] }>('/api/groups?status=ACTIVE&limit=300').catch(() => []), retry: false })
  const [s, setS] = useState<S | null>(null)
  const [pick, setPick] = useState('')
  useEffect(() => { if (data) setS(data) }, [data])
  const save = useMutation({
    mutationFn: (v: S) => fetchApi<S>('/api/installments/settings', { method: 'PUT', body: JSON.stringify(v) }),
    onSuccess: (x) => { qc.setQueryData(['installment-plans'], x); notify.success(L('Saved', 'اتحفظ')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!s) return null
  const lv = (Array.isArray(levels) ? levels : levels?.data ?? [])
  // final test wave 2 (12/12): /api/groups sends «label» (no className) → the group choices were empty
  const gr = (Array.isArray(groups) ? groups : groups?.data ?? []).filter((g) => g.installmentsAllowed !== false)
    .map((g) => ({ ...g, className: [g.label ?? g.className ?? '', g.campus?.name].filter(Boolean).join(' · ') }))
  const nameOf = (key: string) => key.startsWith('g:') ? gr.find((g) => g.id === key.slice(2))?.className ?? key.slice(2) : (() => { const l = lv.find((x) => x.id === key.slice(2)); return l ? (l.subject?.name ? `${l.subject.name} — ${l.name}` : l.name) : key.slice(2) })()
  const extra = [...Object.keys(s.levels).map((k) => `l:${k}`), ...Object.keys(s.groups).map((k) => `g:${k}`)]
  const setExtra = (key: string, plan: Plan | null) => {
    const kind = key.startsWith('g:') ? 'groups' : 'levels'
    const id = key.slice(2)
    const next = { ...s[kind] }
    if (plan) next[id] = plan; else delete next[id]
    setS({ ...s, [kind]: next })
  }
  const allOk = [s.company, ...Object.values(s.levels), ...Object.values(s.groups)].every((p) => sum(p) === 100)
  return (
    <div id="installments" className="space-y-4 rounded-2xl border border-slate-200 bg-white p-4" data-testid="installment-plans">
      <div>
        <h2 className="text-base font-semibold">{L('Instalments with a schedule', 'التقسيط بجدول')}</h2>
        <p className="text-sm text-slate-500">{L('Only for groups that allow instalments. The money paid covers the parts in order; a late part sends a reminder (lessons are never locked) and shows in «your work today».', 'للجروبات اللي مسموح فيها تقسيط بس. الفلوس اللي بتتدفع بتغطي الأقساط بالترتيب؛ القسط المتأخر بيبعت تذكير (الدروس مابتتقفلش) ويظهر في «شغلك النهارده».')}</p>
      </div>
      <div className="space-y-2">
        <p className="text-sm font-semibold text-slate-700">{L('Company plan', 'نظام الشركة')}</p>
        <PlanEditor plan={s.company} onChange={(p) => setS({ ...s, company: p })} />
      </div>
      {extra.map((k) => (
        <div key={k} className="space-y-2 rounded-xl bg-slate-50 p-3">
          <div className="flex items-center justify-between text-sm font-semibold text-slate-700"><span>{k.startsWith('g:') ? L('Group', 'جروب') : L('Level', 'مستوى')}: {nameOf(k)}</span><button type="button" onClick={() => setExtra(k, null)} className="text-rose-600" aria-label={L('Remove', 'شيل')}><Trash2 className="h-4 w-4" /></button></div>
          <PlanEditor plan={(k.startsWith('g:') ? s.groups : s.levels)[k.slice(2)]} onChange={(p) => setExtra(k, p)} />
        </div>
      ))}
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <select className="h-10 min-w-48 rounded-lg border border-slate-200 px-2" value={pick} onChange={(e) => setPick(e.target.value)}>
          <option value="">{L('A level or group with its own plan…', 'مستوى أو جروب ليه نظام خاص…')}</option>
          <optgroup label={L('Levels', 'المستويات')}>{lv.filter((l) => !s.levels[l.id]).map((l) => <option key={l.id} value={`l:${l.id}`}>{l.subject?.name ? `${l.subject.name} — ${l.name}` : l.name}</option>)}</optgroup>
          <optgroup label={L('Groups', 'الجروبات')}>{gr.filter((g) => !s.groups[g.id]).map((g) => <option key={g.id} value={`g:${g.id}`}>{g.className}</option>)}</optgroup>
        </select>
        <button type="button" disabled={!pick} onClick={() => { setExtra(pick, s.company); setPick('') }} className="h-10 rounded-lg border border-slate-200 px-3">{L('Add', 'ضيف')}</button>
      </div>
      <label className="flex items-center gap-2 text-sm text-slate-600">{L('Remind the family (days before each part)', 'فكّر العيلة قبل كل قسط بـ (أيام)')}<input type="number" min={0} max={14} className="h-10 w-20 rounded-lg border border-slate-200 px-2" value={s.remindDaysBefore} onChange={(e) => setS({ ...s, remindDaysBefore: Number(e.target.value) })} /></label>
      {canEdit && <button type="button" disabled={!allOk || save.isPending} onClick={() => save.mutate(s)} className="min-h-10 rounded-xl bg-slate-900 px-4 text-sm font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>}
      {!allOk && <p className="text-xs text-rose-600">{L('Each plan must add up to 100%.', 'كل نظام لازم مجموعه 100%.')}</p>}
    </div>
  )
}
