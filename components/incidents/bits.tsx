'use client'

/** S547: small doors to the incident log from other screens. */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { StatusPill } from '@/components/ui/status-pill'
import { KIND_TEXT, STATE_TEXT, type Kind } from '@/lib/incidents/rules'
import { ShieldAlert } from 'lucide-react'
import { whenText } from './IncidentSheet'

/** «Something happened?» — opens the report with the group chosen. */
export function ReportIncidentLink({ groupId, kind = 'OTHER' }: { groupId?: string; kind?: Kind }) {
  const { can } = useMyPermissions()
  if (!can('incidents', 'create')) return null
  return (
    <Link href={`/dashboard/incidents?new=${kind}${groupId ? `&group=${groupId}` : ''}`} data-testid="report-incident" className="flex min-h-11 items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 text-sm font-medium text-slate-700 hover:border-rose-300">
      <ShieldAlert className="h-4 w-4 text-rose-600" />{L('Something happened (injury, behaviour, broken…)? Report it', 'حصلت حاجة (إصابة، سلوك، حاجة اتكسرت…)؟ بلّغ عنها')}
    </Link>
  )
}

interface Row { id: string; kind: Kind; status: 'OPEN' | 'FOLLOW_UP' | 'CLOSED'; at: string; place: string }
/** On the student's page: his incidents (only what this person may open; nothing shows when there is none). */
export function StudentIncidentsCard({ studentId }: { studentId: string }) {
  const ar = useI18n().locale === 'ar'
  const { can } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['incidents', 'student', studentId], queryFn: () => fetchApi<{ rows: Row[] }>(`/api/incidents?studentId=${studentId}`), enabled: can('incidents', 'read'), staleTime: 60_000 })
  if (!data?.rows.length) return null
  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4" data-testid="student-incidents">
      <h3 className="mb-1 flex items-center gap-2 text-sm font-semibold"><ShieldAlert className="h-4 w-4 text-rose-600" />{L('Incidents', 'حوادث')}</h3>
      {data.rows.slice(0, 5).map((r) => <Link key={r.id} href={`/dashboard/incidents?id=${r.id}`} className="flex min-h-11 items-center justify-between gap-2 border-b border-slate-100 text-sm last:border-0 hover:bg-slate-50"><span>{KIND_TEXT[r.kind].icon} {L(KIND_TEXT[r.kind].en, KIND_TEXT[r.kind].ar)} <span className="text-xs text-slate-500">{whenText(r.at, ar)}</span></span><StatusPill tone={r.status === 'CLOSED' ? 'off' : 'wait'}>{L(STATE_TEXT[r.status].en, STATE_TEXT[r.status].ar)}</StatusPill></Link>)}
    </section>
  )
}
