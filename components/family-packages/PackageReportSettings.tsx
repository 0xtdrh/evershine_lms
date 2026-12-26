'use client'

/** S2744 report (which package earns more after its cost) + the settings of packages and makeup sessions. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { DateInput } from '@/components/ui/date-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { FamilyPackageSettings } from '@/lib/family-packages/rules'
import type { MakeupSettings } from '@/lib/makeup/rules'
import { packageName } from './PackagePick'

interface Line { id: string; name: string; nameAr: string | null; active: number; joined: number; left: number; free: number; tasks: number; tasksDone: number; paid?: number; cost?: number; after?: number }
const cairo = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Africa/Cairo' }).format(new Date())

export function PackageReport() {
  const [from, setFrom] = useState(`${cairo().slice(0, 7)}-01`), [to, setTo] = useState(cairo())
  const { data, isError, refetch } = useQuery({ queryKey: ['package-report', from, to], queryFn: () => fetchApi<Line[]>(`/api/family-packages/report?from=${from}&to=${to}`), enabled: !!from && !!to && from <= to, retry: false })
  const money = data?.some((r) => r.paid !== undefined)
  const best = money ? Math.max(...data!.map((r) => r.after ?? 0)) : 0
  const Cell = ({ t, v, strong }: { t: string; v: React.ReactNode; strong?: boolean }) => <div><dt className="text-xs text-slate-500">{t}</dt><dd className={`text-slate-900 ${strong ? 'text-lg font-bold' : 'font-semibold'}`}>{v}</dd></div>
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end gap-2"><label className="space-y-1 text-xs text-slate-600">{L('From', 'من')}<DateInput value={from} onChange={(e) => setFrom(e.target.value)} /></label><label className="space-y-1 text-xs text-slate-600">{L('To', 'لحد')}<DateInput value={to} onChange={(e) => setTo(e.target.value)} /></label></div>
      {isError ? <ListEmpty title="" failed onRetry={() => refetch()} /> : data && !data.length ? <ListEmpty title={L('No open package yet', 'مفيش باقة مفتوحة لسه')} /> : null}
      {(data ?? []).map((r) => (
        <article key={r.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm">
          <h3 className="mb-2 font-bold text-slate-900">{packageName(r)}{money && best > 0 && r.after === best && <span className="ms-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs text-emerald-800">{L('earns the most', 'الأكتر ربح')}</span>}</h3>
          <dl className="grid grid-cols-3 gap-3 sm:grid-cols-6">
            <Cell t={L('Children now', 'أطفال دلوقتي')} v={r.active} /><Cell t={L('Joined', 'انضموا')} v={r.joined} /><Cell t={L('Stopped', 'وقفوا')} v={r.left} />
            <Cell t={L('Promises kept', 'اتنفّذ من اللي علينا')} v={L(`${r.tasksDone} of ${r.tasks}`, `${r.tasksDone} من ${r.tasks}`)} /><Cell t={L('Free seats', 'مقاعد مجانية')} v={r.free} />
            {r.after !== undefined && <Cell strong t={L('Left after its cost', 'الباقي بعد تكلفتها')} v={<span dir="ltr">{Math.round(r.after).toLocaleString('en-US')}</span>} />}
          </dl>
          {r.paid !== undefined && <p className="mt-2 text-xs text-slate-500">{L(`Paid ${Math.round(r.paid).toLocaleString('en-US')} − features ${Math.round(r.cost ?? 0).toLocaleString('en-US')} a month. Instructor pay is in Profitability.`, `اتدفع ${Math.round(r.paid).toLocaleString('en-US')} − مميزات ${Math.round(r.cost ?? 0).toLocaleString('en-US')} في الشهر. أجر المدرب في «الربحية».`)}</p>}
        </article>
      ))}
    </div>
  )
}

export function PackageSettings({ settings }: { settings: FamilyPackageSettings }) {
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [s, setS] = useState(settings)
  const { data } = useQuery({ queryKey: ['makeup-settings'], queryFn: () => fetchApi<MakeupSettings>('/api/makeup?settings=1') })
  const [edited, setM] = useState<MakeupSettings | null>(null)
  const m = edited ?? data
  const { data: places = [] } = useQuery<{ id: string; name: string; label?: string }[]>({ queryKey: ['campuses'], queryFn: () => fetchApi('/api/campuses'), enabled: can('makeup_sessions', 'approve') })
  const save = async (url: string, body: object) => { try { await fetchApi(url, { method: 'PUT', body: JSON.stringify(body) }); notify.success(L('Saved', 'اتحفظ')); void qc.invalidateQueries({ queryKey: ['family-packages'] }); void qc.invalidateQueries({ queryKey: ['makeup-settings'] }) } catch (e) { notify.error((e as Error).message) } }
  const check = 'flex min-h-11 items-center gap-2 text-sm text-slate-800'
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4">
        <h3 className="font-bold text-slate-900">{L('Packages', 'الباقات')}</h3>
        <label className={check}><input type="checkbox" className="h-4 w-4" checked={s.mix} onChange={(e) => setS({ ...s, mix: e.target.checked })} />{L('Children of different packages may be in the same group', 'أطفال من باقات مختلفة ينفع يبقوا في نفس الجروب')}</label>
        <p className="text-xs text-slate-500">{L('Off = the first child decides the package of the group.', 'لو مقفول = أول طفل يدخل بيحدد باقة الجروب.')}</p>
        <Button className="h-10" onClick={() => save('/api/family-packages/settings', s)}>{L('Save', 'احفظ')}</Button>
      </section>
      {m && can('makeup_sessions', 'approve') && (
        <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-4" id="makeup">
          <h3 className="font-bold text-slate-900">{L('Making up a missed session', 'تعويض حصة فاتت')}</h3>
          <label className={check}><input type="checkbox" className="h-4 w-4" checked={m.on} onChange={(e) => setM({ ...m, on: e.target.checked })} />{L('Allowed', 'مسموح')}</label>
          {m.on && places.length > 1 && (
            <details className="rounded-xl bg-slate-50 px-3" open={m.offPlaces.length > 0}><summary className="flex min-h-11 cursor-pointer items-center text-sm font-medium text-slate-800">{m.offPlaces.length ? L(`Switched off in: ${m.offPlaces.length}`, `مقفول في: ${m.offPlaces.length}`) : L('Switch it off in some places', 'اقفله في أماكن معينة')}</summary>
              {places.map((p) => <label key={p.id} className={check}><input type="checkbox" className="h-4 w-4" checked={m.offPlaces.includes(p.id)} onChange={(e) => setM({ ...m, offPlaces: e.target.checked ? [...m.offPlaces, p.id] : m.offPlaces.filter((x) => x !== p.id) })} />{p.label ?? p.name}</label>)}
              <p className="pb-2 text-xs text-slate-500">{L('Ticked = no new makeup there, even with a package. What is already booked stays.', 'اللي عليه علامة = مفيش تعويض جديد فيه، حتى لو معاه باقة. اللي اتحجز قبل كده يفضل.')}</p>
            </details>
          )}
          <div className="flex flex-wrap items-end gap-2">
            <label className="w-28 space-y-1 text-xs text-slate-600">{L('Without a package', 'من غير باقة')}<Input dir="ltr" type="number" inputMode="numeric" min={0} placeholder={L('no limit', 'من غير حد')} value={m.count ?? ''} onChange={(e) => setM({ ...m, count: e.target.value === '' ? null : Number(e.target.value) })} /></label>
            <label className="space-y-1 text-xs text-slate-600">{L('Every', 'كل')}<select className="h-10 w-full rounded-lg border border-slate-300 bg-white px-2 text-sm" value={m.per} onChange={(e) => setM({ ...m, per: e.target.value as 'MONTH' })}><option value="MONTH">{L('month', 'شهر')}</option><option value="LEVEL">{L('level', 'مستوى')}</option></select></label>
            <label className="w-40 space-y-1 text-xs text-slate-600">{L('Within how many days', 'خلال كام يوم من الغياب')}<Input dir="ltr" type="number" inputMode="numeric" min={1} value={m.daysBack} onChange={(e) => setM({ ...m, daysBack: Number(e.target.value) || 1 })} /></label>
          </div>
          <label className={check}><input type="checkbox" className="h-4 w-4" checked={m.familyBooks} onChange={(e) => setM({ ...m, familyBooks: e.target.checked })} />{L('The family books it from its account', 'العيلة تحجزه بنفسها من حسابها')}</label>
          <Button className="h-10" onClick={() => save('/api/makeup', m)}>{L('Save', 'احفظ')}</Button>
        </section>
      )}
    </div>
  )
}
