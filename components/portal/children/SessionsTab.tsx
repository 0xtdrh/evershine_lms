'use client'

/**
 * «أولادي» tab «حصصه» (owner 9/12): next sessions with «هيغيب» on the row, past sessions with «عذر» on an absence (S607),
 * freeze / change, One-to-One and recorded courses when the child has them. Everything loads only when the tab opens (S615).
 */

import { HomeActivityFamily } from '@/components/portal/HomeActivityFamily'
import Link from 'next/link'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { UpcomingSessionsCard } from '@/components/portal/UpcomingSessionsCard'
import { AttendanceTimeline } from '@/components/attendance/AttendanceTimeline'
import { ChildExcusesCard } from '@/components/portal/ChildExcusesCard'
import { ChildOneToOneCard } from '@/components/portal/ChildOneToOneCard'
import { ChildRecordedCard, type PortalCourse } from '@/components/portal/ChildRecordedCard'
import { PauseCircle } from 'lucide-react'
import type { ChildKid } from './ChildCard'
import { Hidden } from './Hidden'
import { MakeupCard } from '@/components/makeup/MakeupCard'
import { CalendarSubscribe } from '@/components/portal/CalendarSubscribe'

const small = 'inline-flex min-h-8 items-center rounded-lg border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-800'

export function SessionsTab({ k }: { k: ChildKid }) {
  const [excuse, setExcuse] = useState<string | null>(null)
  const can = k.areas.requests
  const { data: ex } = useQuery({
    queryKey: ['parent-excuses', k.id],
    queryFn: () => fetchApi<{ sessions: { classSectionId: string; date: string }[]; excuses: { sessionDate: string; status: string }[] }>(`/api/guardian-portal/excuses?studentId=${k.id}`),
    enabled: can, retry: false,
  })
  const open = new Set((ex?.sessions ?? []).map((s) => `${s.classSectionId}|${s.date}`))
  const sent = new Set((ex?.excuses ?? []).filter((e) => e.status === 'PENDING' || e.status === 'APPROVED').map((e) => e.sessionDate))
  const { data: one } = useQuery({ queryKey: ['portal-one-to-one', k.id], queryFn: () => fetchApi<{ open: boolean; levels: unknown[]; requests: unknown[] }>(`/api/guardian-portal/one-to-one?studentId=${k.id}`), enabled: can, retry: false })
  const { data: oneSessions } = useQuery({ queryKey: ['portal-one-to-one-sessions', k.id], queryFn: () => fetchApi<unknown[]>(`/api/guardian-portal/one-to-one/sessions?studentId=${k.id}`), enabled: can, retry: false })
  const { data: recorded } = useQuery({ queryKey: ['portal-recorded', k.id], queryFn: () => fetchApi<PortalCourse[]>(`/api/guardian-portal/recorded?studentId=${k.id}`), retry: false })
  const showOne = !!((one?.open && one.levels?.length) || one?.requests?.length || oneSessions?.length)

  return (
    <div className="space-y-3">
      <UpcomingSessionsCard studentId={k.id} action={(r) => {
        const key = `${r.groupId}|${r.date}`
        if (!can || !open.has(key)) return null
        return sent.has(r.date)
          ? <span className="rounded-full bg-indigo-50 px-2 py-0.5 font-semibold text-indigo-700">{L('Excuse sent', 'العذر اتبعت')}</span>
          : <button type="button" className={small} onClick={() => setExcuse(key)} data-testid="will-miss">{L('Will miss it', k.girl ? 'هتغيب' : 'هيغيب')}</button>
      }} />
      <CalendarSubscribe />
      {k.areas.learning && <HomeActivityFamily studentId={k.id} />}
      {k.recordedOnly ? null : k.areas.learning
        ? <AttendanceTimeline studentId={k.id} action={(gid, date, status) => {
            const key = `${gid}|${date}`
            if (!can || status !== 'ABSENT' || !open.has(key) || sent.has(date)) return null
            return <button type="button" className={`${small} me-2`} onClick={() => setExcuse(key)} data-testid="send-excuse">{L('Send an excuse', 'عذر')}</button>
          }} />
        : <Hidden />}
      {can && !k.recordedOnly && <MakeupCard studentId={k.id} family />}
      {can && !k.recordedOnly && (
        <Link href={`/dashboard/requests?s=${k.id}`} className="flex min-h-11 items-center justify-center gap-2 rounded-2xl border border-dashed border-slate-300 text-sm font-medium text-slate-700">
          <PauseCircle className="h-4 w-4" aria-hidden /> {L('Freeze, stop or change the time', 'تجميد أو إيقاف أو تغيير المعاد')}
        </Link>
      )}
      {showOne && <ChildOneToOneCard studentId={k.id} />}
      {!!recorded?.length && <ChildRecordedCard studentId={k.id} courses={recorded} />}
      <BottomSheet open={!!excuse} onClose={() => setExcuse(null)} title={L(`Excuse for ${k.firstName}`, `عذر غياب ${k.firstName}`)}>
        {excuse && <ChildExcusesCard studentId={k.id} childName={k.firstName} preset={excuse} bare onSent={() => setExcuse(null)} />}
      </BottomSheet>
    </div>
  )
}
