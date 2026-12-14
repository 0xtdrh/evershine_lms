'use client'

/** Last 6 months: how many incomplete groups were saved, and by which solution (owner 13/12). */

import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import { Card, CardContent } from '@/components/ui/card'

interface Report { total: number; open: number; filled: number; joined: number; started: number; cancelled: number; savedStudents: number }

export function ReportCard() {
  const { data: d } = useQuery({ queryKey: ['incomplete-groups', 'report'], queryFn: () => fetchApi<Report>('/api/groups/gathering/report') })
  if (!d?.total) return null
  const rows: [string, number][] = [
    [L('Filled from the waiting list', 'اتملى من قايمة الانتظار'), d.filled], [L('Joined with another group', 'اتجمع مع جروب تاني'), d.joined],
    [L('Started below the minimum', 'بدأ بعدد أقل'), d.started], [L('Cancelled', 'اتلغى'), d.cancelled], [L('Still waiting', 'لسه مستني'), d.open],
  ]
  return (
    <Card data-testid="gathering-report"><CardContent className="space-y-2 pt-4">
      <h2 className="font-semibold text-slate-900">{L('Last 6 months', 'آخر 6 شهور')}</h2>
      <p className="text-sm text-slate-600">{L(`${d.filled + d.joined + d.started} of ${d.total} groups were saved, with ${d.savedStudents} student(s) in them.`, `اتنقذ ${d.filled + d.joined + d.started} من ${arCount(d.total, AR_NOUN.group)}، وكان فيهم ${arCount(d.savedStudents, AR_NOUN.student)}.`)}</p>
      <dl className="divide-y divide-slate-100 text-sm">{rows.map(([k, n]) => <div key={k} className="flex justify-between py-2"><dt className="text-slate-700">{k}</dt><dd className="font-semibold text-slate-900">{n}</dd></div>)}</dl>
    </CardContent></Card>
  )
}
