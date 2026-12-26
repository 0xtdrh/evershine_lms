'use client'
/** S2774: the switch of the first-visit bubbles (team / families), on the user guide page; settings centre → «First-visit tour». */
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { notify } from '@/lib/notify'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { TourSettings as Value } from '@/lib/guide/screen-tour'

const KEY = ['tour-settings']
export function TourSettings() {
  useI18n()
  const { can } = useMyPermissions()
  const allowed = can('platform_settings', 'update')
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: KEY, queryFn: () => fetchApi<Value>('/api/tour/settings'), enabled: allowed })
  if (!allowed || !data) return null
  const set = async (v: Value) => {
    const before = data
    qc.setQueryData(KEY, v)
    try { await fetchApi('/api/tour/settings', { method: 'PUT', body: JSON.stringify(v) }); notify.success(L('Saved', 'اتحفظ')) }
    catch (e) { qc.setQueryData(KEY, before); notify.error((e as Error).message) }
  }
  const row = (k: keyof Value, label: string) => (
    <label className="flex min-h-11 items-center gap-3 text-sm text-slate-700">
      <input type="checkbox" className="h-5 w-5" checked={data[k]} onChange={(e) => set({ ...data, [k]: e.target.checked })} /> {label}
    </label>
  )
  return (
    <section id="tour" data-testid="tour-settings" className="rounded-2xl border border-slate-200 bg-white p-4 print:hidden">
      <h2 className="font-semibold text-slate-900">{L('First-visit tour', 'جولة أول مرة')}</h2>
      <p className="text-sm text-slate-500">{L('Two to four short bubbles the first time a person opens a screen. The «?» beside the page name opens them any time.', 'من فقاعتين لأربعة أول مرة حد يفتح شاشة. وعلامة «؟» جنب اسم الصفحة بتفتحها في أي وقت.')}</p>
      <div className="mt-2 flex flex-wrap gap-x-6">{row('staff', L('For the team', 'للفريق'))}{row('families', L('For parents and students', 'للأهالي والطلاب'))}</div>
    </section>
  )
}
