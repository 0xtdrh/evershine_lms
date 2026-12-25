'use client'

/** S2680: the pay deals — one card a person, made of pieces; a change is a new deal from a date. */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay } from '@/lib/dates/cairo'
import { roleName } from '@/lib/i18n/roles'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { Button } from '@/components/ui/button'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { METRIC_LABEL, PIECE_LABEL, type Piece } from '@/lib/payroll/rules'
import { DealEditor } from './DealEditor'
import { cardClass, egp, send, type DealsData } from './shared'

export function pieceText(p: Piece, d: Pick<DealsData, 'places' | 'partners'>): string {
  const where = p.placeIds.length ? ` (${p.placeIds.map((id) => d.places.find((x) => x.id === id)?.name ?? '').filter(Boolean).join('، ')})` : ''
  const who = p.partnerId ? ` · ${L('paid by', 'على')} ${d.partners.find((x) => x.id === p.partnerId)?.name ?? ''}` : ''
  const t = p.type === 'ALLOWANCE' ? `${p.label}: ${egp(p.amount)}` : p.type === 'PERCENT' ? L(`${p.pct}% of what is collected`, `${p.pct}% من التحصيل`)
    : p.type === 'TARGET' ? L(`${egp(p.amount)} at ${p.target} ${METRIC_LABEL[p.metric ?? 'STUDENTS'].en}`, `${egp(p.amount)} لو وصل ${p.target} ${METRIC_LABEL[p.metric ?? 'STUDENTS'].ar}`)
      : `${L(PIECE_LABEL[p.type].en, PIECE_LABEL[p.type].ar)}: ${egp(p.amount)}`
  return t + where + who
}

export function PayDeals() {
  const { locale } = useI18n()
  const qc = useQueryClient()
  const { can } = useMyPermissions()
  const [edit, setEdit] = useState<{ userId: string; pieces: Piece[] } | null>(null)
  const { data, isError, refetch } = useQuery({ queryKey: ['pay-deals'], queryFn: () => fetchApi<DealsData>('/api/payroll/deals') })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return null
  const refresh = () => { void qc.invalidateQueries({ queryKey: ['pay-deals'] }); void qc.invalidateQueries({ queryKey: ['payroll'] }) }
  const day = (d: string) => (locale === 'ar' ? arDay(d) : d)
  const people = [...data.people].filter((p) => !p.left || data.deals.some((d) => d.userId === p.id)).sort((a, b) => Number(!data.deals.some((d) => d.userId === a.id && d.status === 'PENDING')) - Number(!data.deals.some((d) => d.userId === b.id && d.status === 'PENDING')))
  return (
    <div className="grid gap-3 lg:grid-cols-2">
      {people.map((p) => {
        const deals = data.deals.filter((d) => d.userId === p.id)
        return (
          <article key={p.id} className={cardClass} data-testid="deal-person">
            <header className="flex items-start justify-between gap-2"><div><h3 className="font-bold text-slate-900">{p.name}</h3><p className="text-xs text-slate-500">{p.designation || roleName(p.role, L('en', 'ar') as 'en' | 'ar')}{p.teacherId ? ` · ${L('his group pay is added by itself', 'أجر جروباته بيتضاف لوحده')}` : ''}</p></div>
              {can('salaries', 'create') && !p.left && <Button size="sm" variant="outline" className="h-11 gap-1 bg-white" onClick={() => setEdit({ userId: p.id, pieces: deals.find((d) => d.status === 'APPROVED')?.pieces ?? [] })}>{!deals.length && <Plus className="h-4 w-4" aria-hidden />}{deals.length ? L('New deal', 'اتفاق جديد') : L('Write his deal', 'اكتب اتفاقه')}</Button>}</header>
            {!deals.length && !p.teacherId && <p className="mt-2 text-sm text-amber-800">{L('No deal yet: the sheet cannot count his salary.', 'مالوش اتفاق لسه: الكشف مش هيعرف يحسب مرتبه.')}</p>}
            {deals.slice(0, 4).map((d) => (
              <section key={d.id} className="mt-2 rounded-xl bg-slate-50 p-2 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-600"><span>{L('From', 'من')} {day(d.fromDate)}{d.toDate ? ` ${L('to', 'لحد')} ${day(d.toDate)}` : ''}</span>{d.status === 'PENDING' && <StatusPill tone="wait">{L('Waits for approval', 'مستني موافقة')}</StatusPill>}</div>
                <ul className="mt-1 list-disc ps-5 text-slate-800">{d.pieces.map((x) => <li key={x.id}>{pieceText(x, data)}</li>)}</ul>
                {d.note && <p className="mt-1 text-xs text-slate-600">{d.note}</p>}
                {d.status === 'PENDING' && can('salaries', 'approve') && <div className="mt-2 flex gap-2">{!d.mine && <Button size="sm" className="h-11" onClick={async () => { if (await send(`/api/payroll/deals/${d.id}`, 'PATCH', { action: 'APPROVE' }, L('Approved', 'اتوافق عليه'))) refresh() }}>{L('Approve', 'وافق')}</Button>}<Button size="sm" variant="outline" className="h-11 bg-white" onClick={async () => { if (await send(`/api/payroll/deals/${d.id}`, 'PATCH', { action: 'REJECT' }, L('Refused', 'اترفض'))) refresh() }}>{L('Refuse', 'ارفض')}</Button>{d.mine && <span className="self-center text-xs text-slate-500">{L('You wrote it: another person approves', 'انت اللي كتبته: حد تاني يوافق')}</span>}</div>}
              </section>
            ))}
          </article>
        )
      })}
      {edit && <DealEditor data={data} userId={edit.userId} start={edit.pieces} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); refresh() }} />}
    </div>
  )
}
