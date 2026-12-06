'use client'

/**
 * Registration د4 S425: the «wanted times» tab of the waiting list — families whose child found no group with a seat told us
 * the days + time that suit them. Ideas first (2+ children want the same level / day / time = a new group), then each family.
 */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, dayName } from '@/lib/i18n/client'
import { arCount } from '@/lib/i18n/plural'
import { BAND_TEXT, type Band } from '@/lib/register/wish'

type Wish = { id: string; childName: string; level: string; days: number[]; band: Band; createdAt: string; family: { name: string; phone: string } | null }
type Idea = { levelId: string; level: string; day: number; band: Band; count: number }
export type WantedTimesData = { list: Wish[]; ideas: Idea[] }

export const useWantedTimes = () => useQuery({ queryKey: ['register-wishes'], queryFn: () => fetchApi<WantedTimesData>('/api/register/wishes') })

const CHILD = { one: 'طفل', two: 'طفلين', few: 'أطفال' }
const REQUEST = { one: 'طلب', two: 'طلبين', few: 'طلبات' }

export function WantedTimes({ canClose }: { canClose: boolean }) {
  const qc = useQueryClient()
  const { data, isLoading } = useWantedTimes()
  const close = useMutation({
    mutationFn: (id: string) => fetchApi(`/api/register/wishes/${id}`, { method: 'DELETE' }),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['register-wishes'] }); notify.success(L('Closed', 'اتقفل')) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (isLoading || !data) return null
  if (!data.list.length) return <p className="rounded-xl bg-slate-50 p-4 text-sm text-slate-500">{L('No family is waiting for a time now. When a child finds no group with a seat in the registration, the family can tell us the days and time that suit them — it shows here.', 'مفيش عيلة مستنية ميعاد دلوقتي. لما طفل مايلاقيش جروب فيه مكان في التسجيل، العيلة تقدر تقولنا الأيام والوقت اللي ينفعوها — وهيظهروا هنا.')}</p>
  const when = (days: number[], band: Band) => `${days.map((d) => dayName(d)).join(' · ')} — ${L(BAND_TEXT[band].en, BAND_TEXT[band].ar)}`
  return (
    <div className="space-y-4">
      {data.ideas.length > 0 && (
        <section className="space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50 p-3">
          <h3 className="text-sm font-bold text-emerald-900">💡 {L('Ideas for a new group', 'أفكار لجروب جديد')}</h3>
          <ul className="space-y-1 text-sm text-emerald-900">
            {data.ideas.map((x) => <li key={`${x.levelId}${x.day}${x.band}`}><b>{L(`${x.count} children`, arCount(x.count, CHILD))}</b> {L('want', 'عايزين')} {x.level} — {dayName(x.day)} {L(BAND_TEXT[x.band].en, BAND_TEXT[x.band].ar)}</li>)}
          </ul>
          <p className="text-xs text-emerald-800">{L('Make the group at that time and the families are told by themselves.', 'اعمل الجروب في الميعاد ده والعيلات هتتبلّغ لوحدها.')}</p>
        </section>
      )}
      <ul className="divide-y divide-slate-100 rounded-2xl border border-slate-200 bg-white">
        {data.list.map((w) => (
          <li key={w.id} className="flex flex-wrap items-center gap-3 p-3 text-sm">
            <span className="min-w-0 flex-1">
              <b className="text-slate-900">{w.childName}</b> · {w.level}
              <span className="block text-slate-600">{when(w.days, w.band)}</span>
              {w.family && <span className="block text-xs text-slate-500">{w.family.name} · <a dir="ltr" href={`tel:${w.family.phone}`} className="underline">{w.family.phone}</a></span>}
            </span>
            {canClose && <button type="button" disabled={close.isPending} onClick={() => close.mutate(w.id)} className="min-h-10 rounded-lg border border-slate-200 px-3 text-xs font-semibold text-slate-600">{L('Close', 'اقفل الطلب')}</button>}
          </li>
        ))}
      </ul>
      <p className="text-xs text-slate-500">{L(`${data.list.length} open`, `${arCount(data.list.length, REQUEST)} مفتوحة`)}</p>
    </div>
  )
}
