'use client'

/** The company's event marketing settings: posting tasks, «few seats», the strip, messages a week, a friend's discount, and each automatic invitation on / off. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { MOMENTS, MOMENT_NAME, type MarketingSettings } from '@/lib/events/marketing-rules'

const FIELDS: { key: 'seatsAt' | 'barDays' | 'weeklyMax' | 'friendPct'; min: number; max: number; en: string; ar: string }[] = [
  { key: 'seatsAt', min: 1, max: 50, en: '«Only N seats left» starts at', ar: '«باقي كذا مكان» بتبدأ من' },
  { key: 'barDays', min: 1, max: 30, en: 'The «now» strip shows this many days before', ar: 'شريط «المهم دلوقتي» يظهر قبلها بكام يوم' },
  { key: 'weeklyMax', min: 1, max: 7, en: 'Invitations to one family in a week, at most', ar: 'أقصى عدد دعوات للعيلة في الأسبوع' },
  { key: 'friendPct', min: 0, max: 50, en: 'A new friend’s discount % (0 = none)', ar: 'خصم الصاحب الجديد % (0 = مفيش)' },
]

export function MarketingSettingsCard() {
  useI18n()
  const { can } = useMyPermissions()
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['event-marketing-settings'], queryFn: () => fetchApi<MarketingSettings>('/api/events/marketing-settings') })
  const [edit, setEdit] = useState<MarketingSettings | null>(null)
  const [busy, setBusy] = useState(false)
  const v = edit ?? data
  if (!v) return null
  const off = !can('events', 'approve')
  const save = async () => {
    setBusy(true)
    try { await fetchApi('/api/events/marketing-settings', { method: 'PUT', body: JSON.stringify(v) }); await qc.invalidateQueries({ queryKey: ['event-marketing-settings'] }); setEdit(null); notify.success(L('Saved', 'اتحفظ')) } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  return (
    <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
      <div><h2 className="font-semibold text-slate-900">{L('Marketing of every event', 'تسويق كل الفعاليات')}</h2><p className="text-xs text-slate-500">{L('Each event can choose its own offers inside it.', 'وكل فعالية تقدر تختار عروضها من جواها.')}</p></div>
      <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" disabled={off} checked={v.posts} onChange={(e) => setEdit({ ...v, posts: e.target.checked })} /> {L('Make the posting tasks when an event is published', 'اعمل مهام النشر أول ما الفعالية تتنشر')}</label>
      <div className="grid gap-2 sm:grid-cols-2">
        {FIELDS.map((f) => (
          <label key={f.key} className="flex items-center justify-between gap-2 rounded-xl bg-slate-50 px-3 py-2 text-sm">{L(f.en, f.ar)}
            <input type="number" inputMode="numeric" min={f.min} max={f.max} disabled={off} value={v[f.key]} onChange={(e) => setEdit({ ...v, [f.key]: Math.min(f.max, Math.max(f.min, Math.round(Number(e.target.value)) || f.min)) })} className="h-10 w-16 shrink-0 rounded-lg border border-slate-200 bg-white px-2 text-center" />
          </label>
        ))}
      </div>
      <div>
        <p className="mb-1 text-sm font-medium text-slate-700">{L('Invitations by themselves, when…', 'دعوات لوحدها، لما الطفل…')}</p>
        <div className="grid gap-1 sm:grid-cols-2">{MOMENTS.map((m) => <label key={m} className="flex min-h-10 items-center gap-2 text-sm"><input type="checkbox" className="h-4 w-4" disabled={off} checked={v.rules[m]} onChange={(e) => setEdit({ ...v, rules: { ...v.rules, [m]: e.target.checked } })} /> {L(MOMENT_NAME[m].en, MOMENT_NAME[m].ar)}</label>)}</div>
        <p className="text-xs text-slate-500">{L('Nothing is sent unless a published event was chosen for that moment.', 'مفيش حاجة بتتبعت غير لو فيه فعالية منشورة متعلّم عليها إنها للحظة دي.')}</p>
      </div>
      {!off && edit && <Button disabled={busy} onClick={save}>{L('Save', 'احفظ')}</Button>}
    </section>
  )
}
