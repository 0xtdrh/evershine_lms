'use client'

/** Group policies page: what happens when the next month misses students (owner 13/12). API /api/groups/gathering. */

import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { GATHER_DEFAULTS, type GatherSettings as Settings } from '@/lib/groups/gathering-rules'

export function GatherSettings({ canEdit }: { canEdit: boolean }) {
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['gather-settings'], queryFn: () => fetchApi<{ settings: Settings }>('/api/groups/gathering'), enabled: ready && can('group_gathering', 'read') })
  const [draft, setDraft] = useState<Settings | null>(null)
  const [busy, setBusy] = useState(false)
  if (!data) return null
  const v = draft ?? data.settings ?? GATHER_DEFAULTS
  const save = async () => {
    setBusy(true)
    try {
      await fetchApi('/api/groups/gathering', { method: 'PUT', body: JSON.stringify(v) })
      notify.success(L('Saved', 'اتحفظ')); setDraft(null); await qc.invalidateQueries({ queryKey: ['gather-settings'] })
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false) }
  }
  const num = (k: 'runIfMissing' | 'offerHours' | 'maxWaitDays', label: string, min: number, max: number) => (
    <label className="text-sm">{label}<input type="number" min={min} max={max} disabled={!canEdit || !v.on} className="mt-1 min-h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm disabled:bg-slate-50" value={v[k]} onChange={(e) => setDraft({ ...v, [k]: Number(e.target.value) })} /></label>
  )
  return (
    <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4" data-testid="gather-settings">
      <h2 className="text-base font-semibold text-slate-900">{L('Next month misses students', 'الشهر الجاي ناقصه طلاب')}</h2>
      <p className="text-xs text-slate-600">{L('Only for groups that have a minimum above. The families keep their seats with no invoice, and the empty seats are offered to the waiting list.', 'للجروبات اللي ليها أقل عدد فوق بس. الأهل مكانهم محفوظ من غير فاتورة، والأماكن الفاضية بتتعرض على قايمة الانتظار.')}</p>
      <label className="flex min-h-11 items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={v.on} disabled={!canEdit} onChange={(e) => setDraft({ ...v, on: e.target.checked })} />{L('Wait and complete the group', 'استنى وكمّل الجروب')}</label>
      <div className="grid gap-3 sm:grid-cols-3">
        {num('runIfMissing', L('Start anyway when missing at most', 'ابدأ عادي لو ناقص لحد'), 0, 10)}
        {num('offerHours', L('Hours each family has to answer', 'كام ساعة لرد كل عيلة'), 2, 168)}
        {num('maxWaitDays', L('Longest wait (days)', 'أقصى انتظار (أيام)'), 1, 60)}
      </div>
      {canEdit && draft && <button type="button" disabled={busy} onClick={() => void save()} className="min-h-11 rounded-lg bg-blue-600 px-4 text-sm font-semibold text-white disabled:opacity-50">{L('Save', 'احفظ')}</button>}
    </section>
  )
}
