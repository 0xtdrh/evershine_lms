'use client'

/** S547: «what happened at our place» — the manager's words for the body, never a child's name. Shows only when there is something. */
import { useQuery } from '@tanstack/react-query'
import { StatusPill } from '@/components/ui/status-pill'
import { L, useI18n } from '@/lib/i18n/client'
import { cairoToday } from '@/lib/dates/cairo'
import { KIND_TEXT, type Kind } from '@/lib/incidents/rules'
import { dayText, get } from './bits'

interface Row { id: string; kind: Kind; closed: boolean; at: string; place: string; group: string | null; text: string }

export function PartnerIncidents({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const { data } = useQuery({ queryKey: ['pp-incidents', as], queryFn: () => get<Row[]>('/api/partner-portal/incidents', as) })
  if (!data?.length) return null
  return (
    <section className="space-y-2" data-testid="pp-incidents">
      <h3 className="text-sm font-bold text-slate-900">{L('What happened at your place', 'حاجات حصلت في المكان عندكم')}</h3>
      {data.map((r) => (
        <div key={r.id} className="rounded-2xl border border-slate-200 bg-white p-3">
          <div className="flex items-start justify-between gap-2"><p className="text-sm font-semibold text-slate-900">{KIND_TEXT[r.kind].icon} {L(KIND_TEXT[r.kind].en, KIND_TEXT[r.kind].ar)}</p><StatusPill tone={r.closed ? 'good' : 'wait'}>{r.closed ? L('Finished', 'خلصت') : L('We are following it', 'بنتابعها')}</StatusPill></div>
          <p className="text-xs text-slate-500">{dayText(cairoToday(new Date(r.at)), locale)} · {r.place}{r.group ? ` · ${r.group}` : ''}</p>
          <p className="mt-1 whitespace-pre-wrap text-sm text-slate-700" dir="auto">{r.text}</p>
        </div>
      ))}
    </section>
  )
}
