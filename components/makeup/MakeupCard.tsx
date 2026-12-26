'use client'

/** a05: the sessions a child missed and the makeup of each — the family («حصصه») and the student page use the same card. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { CalendarPlus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { ask } from '@/components/ui/confirm-dialog'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import type { missedSessions } from '@/lib/makeup/engine'
import type { Option } from '@/lib/makeup/rules'

type Data = Awaited<ReturnType<typeof missedSessions>>
type Missed = Data['sessions'][number]
const day = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'long' })
const btn = 'inline-flex min-h-11 items-center rounded-lg border border-slate-300 bg-white px-3 text-sm font-semibold text-slate-800 disabled:opacity-50'

export function MakeupCard({ studentId, family }: { studentId: string; family?: boolean }) {
  useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const base = family ? '/api/guardian-portal/makeup' : '/api/makeup'
  const { data } = useQuery({ queryKey: ['makeup', studentId], queryFn: () => fetchApi<Data>(`${base}?student=${studentId}`), retry: false, enabled: family || can('makeup_sessions', 'read') })
  const [open, setOpen] = useState<Missed | null>(null)
  const [busy, setBusy] = useState(false)
  const { data: options, isLoading, isError } = useQuery({ queryKey: ['makeup-options', studentId, open?.groupId, open?.date], queryFn: () => fetchApi<Option[]>(`${base}?student=${studentId}&from=${open!.groupId}&date=${open!.date}`), enabled: !!open, retry: false })
  // nothing to say: switched off (here or everywhere), or every missed session is old / over
  const list = (data?.sessions ?? []).filter((s) => s.makeup || (s.no !== 'OLD' && s.no !== 'OFF'))
  if (!data?.settings.on || !list.length) return null
  const book = family ? data.settings.familyBooks : can('makeup_sessions', 'create'), left = list[0].allowance
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['makeup', studentId] }); void qc.invalidateQueries({ queryKey: ['makeup-options'] }) }
  const take = async (o: Option) => {
    if (!open || !(await ask(L(`Book ${day(o.date)} at ${o.time} with ${o.group}?`, `تحجز ${day(o.date)} الساعة ${o.time} مع ${o.group}؟`)))) return
    setBusy(true)
    try {
      await fetchApi(base, { method: 'POST', body: JSON.stringify({ studentId, fromGroupId: open.groupId, missedDate: open.date, toGroupId: o.groupId, date: o.date }) })
      notify.success(L('Booked', 'اتحجزت')); setOpen(null)
    } catch (e) { notify.error((e as Error).message) } finally { setBusy(false); refresh() }
  }
  const cancel = async (id: string) => {
    if (!(await ask(L('Cancel this makeup? It can be booked again.', 'تلغي التعويض ده؟ تقدر تحجز غيره بعدها.')))) return
    try { await (family ? fetchApi(`${base}?id=${id}`, { method: 'DELETE' }) : fetchApi(`${base}/${id}`, { method: 'PATCH', body: JSON.stringify({ status: 'CANCELLED' }) })); notify.success(L('Cancelled', 'اتلغى')) } catch (e) { notify.error((e as Error).message) } finally { refresh() }
  }
  const STATE: Record<string, string> = { BOOKED: L('booked', 'محجوز'), ATTENDED: L('made up ✓', 'اتعوّضت ✓'), MISSED: L('did not come', 'ماجاش') }
  return (
    <section className="space-y-2 rounded-2xl border border-slate-200 bg-white p-3" data-testid="makeup-card">
      <h3 className="flex items-center gap-2 text-sm font-bold text-slate-900"><CalendarPlus className="h-4 w-4 text-violet-700" aria-hidden />{L('Make up a missed session', 'عوّض حصة فاتت')}</h3>
      {left.left !== null && <p className="text-xs text-slate-600">{left.per === 'MONTH' ? L(`${left.left} left this month of ${left.count}`, `فاضل ${left.left} من ${left.count} الشهر ده`) : L(`${left.left} left this level of ${left.count}`, `فاضل ${left.left} من ${left.count} المستوى ده`)}</p>}
      <ul className="divide-y divide-slate-100">
        {list.map((s) => (
          <li key={`${s.groupId}${s.date}`} className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm">
            <span className="min-w-0 text-slate-800"><b>{day(s.date)}</b> <span className="text-xs text-slate-500">{s.group}</span>
              {s.makeup && <span className="block text-xs text-violet-800">{STATE[s.makeup.status]}: {day(s.makeup.date)} <span dir="ltr">{s.makeup.time}</span> · {s.makeup.group} · {s.makeup.place}</span>}
              {!s.makeup && s.noText && <span className="block text-xs text-slate-500">{L(s.noText.en, s.noText.ar)}</span>}
            </span>
            {s.makeup?.status === 'BOOKED' && (family || can('makeup_sessions', 'update')) && <button type="button" className={btn} onClick={() => cancel(s.makeup!.id)}>{L('Cancel', 'إلغاء')}</button>}
            {!s.no && !s.makeup && (book ? <button type="button" className={btn} onClick={() => setOpen(s)} data-testid="makeup-open">{L('Choose a time', 'اختار ميعاد')}</button> : family ? <span className="text-xs text-slate-600">{L('Call the branch to book it', 'كلّم الفرع يحجزها')}</span> : null)}
          </li>
        ))}
      </ul>
      <BottomSheet open={!!open} onClose={() => setOpen(null)} title={L('Choose a time', 'اختار ميعاد')}>
        {isLoading ? <p className="p-3 text-sm text-slate-500">{L('Loading…', 'بيحمّل…')}</p> : isError ? <p className="p-3 text-sm text-rose-800">{L('Could not load the times. Try again.', 'المواعيد ماحمّلتش. جرّب تاني.')}</p>
          : !options?.length ? <p className="p-3 text-sm text-slate-700">{L('No other group of the same level has a free place in the next three weeks. Look again later or call the branch.', 'مفيش جروب تاني في نفس المستوى فيه مكان في الـ3 أسابيع الجاية. بص تاني بعدين أو كلّم الفرع.')}</p>
            : <ul className="space-y-2">{options.map((o) => (
              <li key={`${o.groupId}${o.date}`}><button type="button" disabled={busy} onClick={() => take(o)} className="w-full rounded-xl border border-slate-200 bg-white p-3 text-start text-sm hover:border-violet-400 disabled:opacity-50">
                <b className="text-slate-900">{day(o.date)} <span dir="ltr">{o.time}</span></b>{o.same && <span className="ms-2 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-800">{L('same lesson', 'نفس الدرس')}</span>}
                <span className="block text-xs text-slate-600">{o.group} · {o.place}{o.mode === 'ONLINE' ? ` · ${L('online', 'أونلاين')}` : ''}{o.free !== null ? ` · ${L(`free places: ${o.free}`, `أماكن فاضية: ${o.free}`)}` : ''}</span>
              </button></li>
            ))}</ul>}
      </BottomSheet>
    </section>
  )
}
