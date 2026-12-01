'use client'

/** 6-4 CRM settings (crm:approve): first-contact deadline in working hours, the working days / hours, who gets new files. */
import { useEffect, useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, dayName } from '@/lib/i18n/client'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { KIND_TEXT, t3, type Options } from './labels'

type Rule = { campusId: string | null; kind: string | null; userIds: string[] }
type Stage = { key: string; en: string; ar: string; chance: number }
type S = { firstContactHours: number; workHours: { days: number[]; from: number; to: number }; rules: Rule[]; bodyStages: Stage[] }
const inp = 'h-11 w-full rounded-xl border border-slate-200 bg-white px-3 text-sm'

export function CrmSettingsPanel({ opts }: { opts?: Options }) {
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['crm-settings'], queryFn: () => fetchApi<S>('/api/crm/settings') })
  const [s, setS] = useState<S | null>(null)
  useEffect(() => { if (data) setS(data) }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi<S>('/api/crm/settings', { method: 'PUT', body: JSON.stringify(s) }),
    onSuccess: () => { notify.success(L('Saved', 'اتحفظ')); qc.invalidateQueries({ queryKey: ['crm-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  const imp = useMutation({
    mutationFn: () => fetchApi<{ made: number }>('/api/crm/import', { method: 'POST' }),
    onSuccess: (x) => { notify.success(L(`${x.made} brought in`, `اتنقل ${x.made}`)); qc.invalidateQueries({ queryKey: ['crm'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!s) return <PageSkeleton variant="list" rows={3} title={false} />
  const setRule = (i: number, r: Partial<Rule>) => setS({ ...s, rules: s.rules.map((x, j) => (j === i ? { ...x, ...r } : x)) })
  return (
    <div className="space-y-4">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('First contact', 'أول تواصل')}</h2>
        <label className="block space-y-1 text-sm font-medium text-slate-700">{L('A new contact must be called within (working hours)', 'العميل الجديد لازم يتكلّم خلال (ساعات عمل)')}
          <input type="number" min={0.5} max={72} step={0.5} className={inp} value={s.firstContactHours} onChange={(e) => setS({ ...s, firstContactHours: Number(e.target.value) })} />
        </label>
        <p className="text-xs text-slate-500">{L('Late ones go to the branch manager once.', 'المتأخر بيروح لمدير الفرع مرة واحدة.')}</p>
        <div className="space-y-1 text-sm font-medium text-slate-700">{L('Working days', 'أيام العمل')}
          <div className="flex flex-wrap gap-1.5">
            {[6, 0, 1, 2, 3, 4, 5].map((d) => {
              const on = s.workHours.days.includes(d)
              return <button key={d} type="button" aria-pressed={on} onClick={() => setS({ ...s, workHours: { ...s.workHours, days: on ? s.workHours.days.filter((x) => x !== d) : [...s.workHours.days, d] } })} className={`min-h-10 rounded-xl border px-3 text-sm ${on ? 'border-indigo-600 bg-indigo-600 text-white' : 'border-slate-200 bg-white text-slate-600'}`}>{dayName(d)}</button>
            })}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('From (hour)', 'من (الساعة)')}<input type="number" min={0} max={23} className={inp} value={s.workHours.from} onChange={(e) => setS({ ...s, workHours: { ...s.workHours, from: Number(e.target.value) } })} /></label>
          <label className="block space-y-1 text-sm font-medium text-slate-700">{L('To (hour)', 'لـ (الساعة)')}<input type="number" min={1} max={24} className={inp} value={s.workHours.to} onChange={(e) => setS({ ...s, workHours: { ...s.workHours, to: Number(e.target.value) } })} /></label>
        </div>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('Who gets new contacts', 'مين بياخد العملاء الجداد')}</h2>
        <p className="text-xs text-slate-500">{L('The most specific rule wins (branch + type, then branch, then type). New contacts go in turn to the person with the fewest open ones. No rule = the branch secretaries.', 'القاعدة الأدق بتكسب (فرع + نوع، بعدين فرع، بعدين نوع). العميل الجديد بيروح بالدور للي عنده أقل عدد مفتوح. مفيش قاعدة = سكرتارية الفرع.')}</p>
        {s.rules.map((r, i) => (
          <div key={i} className="space-y-2 rounded-xl border border-slate-200 p-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <select aria-label={L('Branch', 'الفرع')} className={inp} value={r.campusId ?? ''} onChange={(e) => setRule(i, { campusId: e.target.value || null })}><option value="">{L('Any branch', 'أي فرع')}</option>{opts?.campuses.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select>
              <select aria-label={L('Type', 'النوع')} className={inp} value={r.kind ?? ''} onChange={(e) => setRule(i, { kind: e.target.value || null })}><option value="">{L('Any type', 'أي نوع')}</option>{Object.keys(KIND_TEXT).map((k) => <option key={k} value={k}>{t3(KIND_TEXT, k)}</option>)}</select>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {opts?.people.map((p) => {
                const on = r.userIds.includes(p.id)
                return <button key={p.id} type="button" aria-pressed={on} onClick={() => setRule(i, { userIds: on ? r.userIds.filter((x) => x !== p.id) : [...r.userIds, p.id] })} className={`min-h-9 rounded-full border px-3 text-xs ${on ? 'border-indigo-600 bg-indigo-50 font-semibold text-indigo-700' : 'border-slate-200 text-slate-600'}`}>{p.name}</button>
              })}
            </div>
            <button type="button" onClick={() => setS({ ...s, rules: s.rules.filter((_, j) => j !== i) })} className="inline-flex min-h-9 items-center gap-1 text-xs font-semibold text-rose-600"><Trash2 className="h-3.5 w-3.5" />{L('Remove rule', 'شيل القاعدة')}</button>
          </div>
        ))}
        <button type="button" onClick={() => setS({ ...s, rules: [...s.rules, { campusId: null, kind: null, userIds: [] }] })} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-600"><Plus className="h-4 w-4" />{L('Add a rule', 'ضيف قاعدة')}</button>
      </section>

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('Stages for schools and companies', 'مراحل المدارس والشركات')}</h2>
        <p className="text-xs text-slate-500">{L('Each deal moves through these stages by hand. The % is the chance used for the expected income. Won / lost are always there.', 'كل صفقة بتتنقل في المراحل دي بإيد الموظف. النسبة = فرصة الكسب اللي بيتحسب بيها الدخل المتوقع. «كسبناها» و«خسرناها» موجودين دايماً.')}</p>
        {s.bodyStages.map((st, i) => (
          <div key={i} className="grid grid-cols-[1fr_1fr_4.5rem_auto] items-center gap-2">
            <input aria-label={L('Arabic name', 'الاسم عربي')} dir="rtl" className={inp} value={st.ar} onChange={(e) => setS({ ...s, bodyStages: s.bodyStages.map((x, j) => (j === i ? { ...x, ar: e.target.value } : x)) })} />
            <input aria-label={L('English name', 'الاسم إنجليزي')} dir="ltr" className={inp} value={st.en} onChange={(e) => setS({ ...s, bodyStages: s.bodyStages.map((x, j) => (j === i ? { ...x, en: e.target.value } : x)) })} />
            <input aria-label={L('Chance %', 'الفرصة %')} type="number" min={0} max={100} className={inp} value={st.chance} onChange={(e) => setS({ ...s, bodyStages: s.bodyStages.map((x, j) => (j === i ? { ...x, chance: Number(e.target.value) } : x)) })} />
            <button type="button" aria-label={L('Remove', 'شيل')} disabled={s.bodyStages.length < 2} onClick={() => setS({ ...s, bodyStages: s.bodyStages.filter((_, j) => j !== i) })} className="grid h-11 w-9 place-items-center text-slate-400 disabled:opacity-30"><Trash2 className="h-4 w-4" /></button>
          </div>
        ))}
        {s.bodyStages.length < 10 && <button type="button" onClick={() => setS({ ...s, bodyStages: [...s.bodyStages, { key: '', en: '', ar: '', chance: 50 }] })} className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-dashed border-slate-300 px-3 text-sm font-semibold text-slate-600"><Plus className="h-4 w-4" />{L('Add a stage', 'ضيف مرحلة')}</button>}
      </section>

      <button type="button" disabled={save.isPending} onClick={() => save.mutate()} className="min-h-12 w-full rounded-xl bg-indigo-600 font-semibold text-white disabled:opacity-50">{L('Save settings', 'احفظ الإعدادات')}</button>

      <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="font-bold text-slate-900">{L('Old website requests', 'طلبات الموقع القديمة')}</h2>
        <p className="text-xs text-slate-500">{L('Bring the requests sent before the CRM into it (once; the same mobile stays one file).', 'هات الطلبات اللي اتبعتت قبل الـ CRM جوّاه (مرة واحدة؛ نفس الموبايل يفضل ملف واحد).')}</p>
        <button type="button" disabled={imp.isPending} onClick={() => imp.mutate()} className="min-h-11 rounded-xl border border-slate-200 px-4 text-sm font-semibold text-slate-700 disabled:opacity-50">{L('Bring them in', 'هاتهم')}</button>
      </section>
    </div>
  )
}
