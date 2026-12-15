'use client'

/**
 * S958 (owner 15/12): the trips of every instructor to partner places in a month (the allowance each place gets is set on
 * the partner card) — with «turn it into a bonus» instead of writing it by hand. A bonus goes on the instructor's pay
 * statement like any manual adjustment; the same month is never turned twice.
 */
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bus, Loader2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { cairoToday } from '@/lib/dates/cairo'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { LoadFailed } from '@/components/ui/list-empty'
import { ask } from '@/components/ui/confirm-dialog'

type Row = { teacherId: string; name: string; trips: number; amount: number; bonus: number | null }
const egp = (n: number) => `${n.toLocaleString('en-US', { maximumFractionDigits: 2 })} ${L('EGP', 'ج.م')}`
const lastMonth = () => { const [y, m] = cairoToday().slice(0, 7).split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}` }

export function TransportBonusCard() {
  useI18n()
  const { can } = useMyPermissions()
  const qc = useQueryClient()
  const [ym, setYm] = useState(lastMonth)
  const q = useQuery({
    queryKey: ['salaries-transport', ym],
    queryFn: () => fetchApi<{ rows: Row[]; total: number } | null>(`/api/teachers/transport?month=${ym}`),
    enabled: /^\d{4}-\d{2}$/.test(ym) && can('salaries', 'read'),
  })
  const make = useMutation({
    mutationFn: (teacherId: string) => fetchApi<{ amount: number }>('/api/teachers/transport', { method: 'POST', body: JSON.stringify({ month: ym, teacherId }) }),
    onSuccess: (r) => { notify.success(L(`Bonus of ${egp(r.amount)} added to the pay statement`, `اتضافت مكافأة ${egp(r.amount)} على كشف الحساب`)); void qc.invalidateQueries({ queryKey: ['salaries-transport'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!can('salaries', 'read')) return null
  const rows = q.data?.rows ?? []
  return (
    <Card className="border border-slate-200/80 shadow-md" data-testid="transport-card">
      <CardHeader className="pb-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="flex items-center gap-2 text-base font-bold text-slate-800"><Bus className="h-5 w-5 text-indigo-600" />{L('Partner transport', 'مواصلات أماكن الشركاء')}</CardTitle>
          <Input type="month" value={ym} max={cairoToday().slice(0, 7)} onChange={(e) => setYm(e.target.value)} aria-label={L('Month', 'الشهر')} className="h-9 w-40" />
        </div>
        <CardDescription className="text-xs">{L('Trips of each instructor to partner places × the allowance of the place (set on the partner card).', 'مشاوير كل مدرب لأماكن الشركاء × بدل المكان (بيتحدد في كارت الشريك).')}</CardDescription>
      </CardHeader>
      <CardContent>
        {q.isError ? <LoadFailed compact onRetry={() => { void q.refetch() }} />
          : q.isLoading ? <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" />{L('Loading…', 'بيحمّل…')}</p>
          : !rows.length ? <p className="text-sm text-slate-500">{L('No trips to partner places in this month.', 'مفيش مشاوير لأماكن الشركاء في الشهر ده.')}</p>
          : (
            <ul className="divide-y divide-slate-100 text-sm">
              {rows.map((x) => (
                <li key={x.teacherId} className="flex flex-wrap items-center justify-between gap-2 py-2" data-testid="transport-row">
                  <span className="min-w-0 text-slate-800">{x.name} <span className="text-xs text-slate-500">· {L(`${x.trips} trip(s)`, arCount(x.trips, AR_NOUN.trip))}</span></span>
                  <span className="flex items-center gap-2">
                    <span className="tabular-nums text-slate-900">{egp(x.amount)}</span>
                    {x.bonus != null
                      ? <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">{L('Bonus ✓', 'اتحوّلت مكافأة ✓')}</span>
                      : can('salaries', 'create') && <Button size="sm" variant="outline" className="h-9" data-testid="transport-bonus" disabled={make.isPending} onClick={async () => { if (await ask(L(`Add a bonus of ${egp(x.amount)} to ${x.name}'s pay statement?`, `نضيف مكافأة ${egp(x.amount)} على كشف حساب ${x.name}؟`), { yes: L('Add the bonus', 'ضيف المكافأة') })) make.mutate(x.teacherId) }}>{L('Turn into a bonus', 'حوّلها مكافأة')}</Button>}
                  </span>
                </li>
              ))}
              <li className="flex items-center justify-between gap-3 py-2 font-bold"><span>{L('Total', 'الإجمالي')}</span><span className="tabular-nums">{egp(q.data?.total ?? 0)}</span></li>
            </ul>
          )}
      </CardContent>
    </Card>
  )
}
