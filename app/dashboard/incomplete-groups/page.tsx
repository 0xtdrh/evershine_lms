'use client'

/**
 * «الجروبات اللي مش كاملة» (F15 29/11, new design 13/12 docs/design-incomplete-groups.md): first the running groups whose
 * answers say the next month will miss students (early alert), then every group under its minimum with one suggested
 * solution and the others behind it.
 */

import { useState, type ReactNode } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { UsersRound } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent } from '@/components/ui/card'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Decide, type Decision } from '@/components/groups/incomplete/Decide'
import { GroupCard } from '@/components/groups/incomplete/GroupCard'
import { ReportCard } from '@/components/groups/incomplete/ReportCard'
import { FormerList, SeatsBar } from '@/components/groups/incomplete/parts'
import type { Risk, Row } from '@/components/groups/incomplete/types'

function RiskCard({ r }: { r: Risk }) {
  return (
    <Card data-testid="risk-group"><CardContent className="space-y-3 pt-4">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <Link href={`/dashboard/groups?group=${r.id}`} className="block truncate font-semibold text-slate-900 underline-offset-2 hover:underline">{r.name}</Link>
          <p className="text-xs text-slate-500">{r.level} · {r.branch}</p>
        </div>
        <span className="shrink-0 rounded-full bg-amber-50 px-2 py-1 text-xs font-semibold text-amber-800">{r.sessionsLeft ? L(`${r.sessionsLeft} session(s) left`, `فاضل ${arCount(r.sessionsLeft, AR_NOUN.session)}`) : L('month ended', 'الشهر خلص')}</span>
      </div>
      <div className="space-y-1.5">
        <SeatsBar taken={r.yes} pending={r.pending} min={r.min} />
        <p className="text-xs text-slate-600">{L(`${r.yes} continuing · ${r.pending} no answer · ${r.no} leaving · needs ${r.min}`, `${r.yes} مكمّلين · ${r.pending} ماردّوش · ${r.no} مش مكمّلين · محتاج ${r.min}`)}</p>
      </div>
      <p className="text-sm text-slate-700">{r.waiting
        ? L(`Waiting for this level: ${r.waiting}. The seats are offered to them by themselves once the month ends.`, `مستنيين المستوى ده: ${r.waiting}. الأماكن هتتعرض عليهم لوحدها أول ما الشهر يخلص.`)
        : L('Nobody is waiting for this level: call the families now.', 'مفيش حد مستني المستوى ده: كلّم الأهالي من دلوقتي.')}</p>
      {r.pending > 0 && <Link href="/dashboard/renewals" className="inline-flex min-h-11 items-center text-sm font-semibold text-[#1E7FA0]">{L('Ask who did not answer', 'اسأل اللي ماردّش')}</Link>}
      <FormerList people={r.former} group={r.name} />
    </CardContent></Card>
  )
}

const Head = ({ children, n }: { children: ReactNode; n: number }) => <h2 className="text-sm font-semibold text-slate-700">{children} <span className="font-normal text-slate-500">({n})</span></h2>

/** A wait that ended comes first, then next months, then new groups, then the ones that already run. */
const rank = (r: Row) => (r.gathering?.held && r.gathering.stage !== 'WAIT' ? 0 : r.running ? 3 : r.nextMonth ? 1 : 2)

export default function IncompleteGroupsPage() {
  const { dir } = useI18n()
  const { can, ready } = useMyPermissions()
  const { data: session } = useSession()
  const { data, isLoading } = useQuery({ queryKey: ['incomplete-groups'], queryFn: () => fetchApi<Row[]>('/api/groups/incomplete'), enabled: ready })
  const early = useQuery({ queryKey: ['incomplete-groups', 'risk'], queryFn: () => fetchApi<{ risk: Risk[] }>('/api/groups/gathering'), enabled: ready && can('group_gathering', 'read') })
  const [open, setOpen] = useState<{ row: Row; kind: Decision } | null>(null)
  if (!ready) return <PageSkeleton variant="cards" rows={3} />
  if (!can('class_sections', 'read') || !can('group_start', 'read')) return <AccessDenied title={L('Incomplete groups', 'الجروبات اللي مش كاملة')} message={L('You do not have access to groups.', 'مش عندك صلاحية للجروبات.')} />
  const risk = early.data?.risk ?? []
  const rows = [...(data ?? [])].sort((a, b) => rank(a) - rank(b))
  const loading = isLoading || early.isLoading
  return (
    <div className="mx-auto max-w-3xl space-y-4" dir={dir}>
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><UsersRound className="h-7 w-7 text-[#1E7FA0]" aria-hidden /> {L('Incomplete groups', 'الجروبات اللي مش كاملة')}</h1>
        <p className="mt-1 text-sm text-slate-600">{L('Groups that miss students, with the best solution for each.', 'جروبات ناقصها طلاب، وأنسب حل لكل واحد.')}</p>
      </div>
      {loading && <PageSkeleton variant="cards" rows={3} title={false} />}
      {risk.length > 0 && <section className="space-y-3"><Head n={risk.length}>{L('At risk: the month ends soon', 'في خطر: الشهر قرب يخلص')}</Head>{risk.map((r) => <RiskCard key={r.id} r={r} />)}</section>}
      {rows.length > 0 && <section className="space-y-3"><Head n={rows.length}>{L('Miss students now', 'ناقصها طلاب دلوقتي')}</Head>{rows.map((r) => <GroupCard key={r.id} r={r} me={session?.user?.id} onDecide={(kind) => setOpen({ row: r, kind })} />)}</section>}
      {data && !loading && !rows.length && !risk.length && <Card><CardContent className="py-8 text-center text-sm text-slate-600">{L('Every group has its minimum.', 'كل الجروبات مكمّلة العدد.')}</CardContent></Card>}
      {can('group_gathering', 'read') && <ReportCard />}
      {open && <Decide row={open.row} kind={open.kind} onClose={() => setOpen(null)} />}
    </div>
  )
}
