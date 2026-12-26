'use client'

/**
 * Student / parent portal (2026-10-17): the coming sessions on their real dates — a holiday shows "postponed",
 * a cancelled session shows "cancelled", a makeup session is marked. Data: /api/students/[id|me]/upcoming-sessions.
 */

import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { L, useI18n } from '@/lib/i18n/client'
import { CalendarClock } from 'lucide-react'
import type { ReactNode } from 'react'
import { sessionOfLabel } from '@/lib/groups/session-label'

interface Row {
  groupId: string; group: string; course: string | null; date: string; time: string
  status: 'SCHEDULED' | 'NOT_STARTED' | 'CANCELLED' | 'HOLIDAY' | 'HELD' | 'MISSING'
  sessionNumber: number | null; totalSessions: number; isExtra: boolean; cancelReason: string | null; mode?: 'BRANCH' | 'ONLINE' | 'RECORDED'; bring?: { ar: string; en: string } | null
}

const time12 = (t: string, ar: boolean) => {
  const [h, m] = t.split(':').map(Number)
  if (Number.isNaN(h)) return t
  return `${((h + 11) % 12) + 1}:${String(m || 0).padStart(2, '0')} ${h < 12 ? (ar ? 'ص' : 'AM') : (ar ? 'م' : 'PM')}`
}

/** «أولادي» (9/12, S607): `action` adds a button on a session row (the parent's «هيغيب»). */
export function UpcomingSessionsCard({ studentId, action }: { studentId?: string; action?: (r: { groupId: string; date: string; status: string }) => ReactNode }) {
  const ar = useI18n().locale === 'ar'
  const { data } = useQuery({
    queryKey: ['upcoming-sessions', studentId ?? 'me'],
    queryFn: () => fetchApi<{ today: string | null; sessions: Row[]; waiting?: { groupId: string; group: string; course: string | null; state: string; expectedStartDate: string | null; firstSession: string | null }[] }>(`/api/students/${studentId ?? 'me'}/upcoming-sessions`),
    retry: false,
  })
  const rows = data?.sessions ?? []
  const waiting = data?.waiting ?? []
  if (!rows.length && !waiting.length) return null
  const longDay = (d: string | null) => (d ? new Date(`${d}T12:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'Africa/Cairo', weekday: 'long', day: 'numeric', month: 'long' }) : '')
  const dayText = (d: string) => (d === data?.today ? L('Today', 'النهارده')
    : new Date(`${d}T00:00:00Z`).toLocaleDateString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }))
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="h-5 w-5 text-indigo-600" />{L('Next sessions', 'الحصص الجاية')}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-1.5 text-sm">
        {waiting.map((w) => (
          <div key={`w-${w.groupId}`} className={`rounded-lg border px-3 py-2 ${w.state === 'READY' ? 'border-emerald-200 bg-emerald-50' : 'border-amber-200 bg-amber-50'}`}>
            <p className="font-semibold text-slate-900">{w.course ? `${w.course} · ` : ''}{w.group}</p>
            <p className="text-xs text-slate-700">{w.state === 'READY'
              ? L(`The group is complete — the first session is ${longDay(w.firstSession)}.`, `الجروب كمل — أول حصة ${longDay(w.firstSession)}.`)
              : L(`Waiting for the group to be complete${w.expectedStartDate ? ` · expected start ${longDay(w.expectedStartDate)}` : ''}. We will tell you the first session.`, `مستني الجروب يكمل${w.expectedStartDate ? ` · البداية المتوقعة ${longDay(w.expectedStartDate)}` : ''}. هنبلغك بأول حصة.`)}</p>
          </div>
        ))}
        {rows.map((r, i) => {
          const off = r.status === 'HOLIDAY' || r.status === 'CANCELLED'
          // H01 (11/12): «first session» only on the group's first one (every session before the start is NOT_STARTED)
          const firstOfGroup = r.status === 'NOT_STARTED' && !rows.slice(0, i).some((x) => x.groupId === r.groupId && x.status === 'NOT_STARTED')
          return (
            <div key={`${r.groupId}-${r.date}-${r.time}`}
              className={`flex flex-wrap items-center justify-between gap-2 rounded-lg border px-3 py-2 ${r.status === 'HOLIDAY' ? 'border-sky-200 bg-sky-50' : r.status === 'CANCELLED' ? 'border-slate-200 bg-slate-50' : 'border-slate-200'}`}>
              <div className="min-w-0">
                <p className={`font-semibold ${off ? 'text-slate-500 line-through' : 'text-slate-900'}`}>{dayText(r.date)} · {time12(r.time, ar)}</p>
                <p className="truncate text-xs text-slate-500">{r.course ? `${r.course} · ` : ''}{r.group}</p>
              </div>
              <span className="flex flex-wrap items-center gap-1.5 text-xs">
                {r.status === 'HOLIDAY' && <span className="rounded-full bg-sky-100 px-2 py-0.5 font-semibold text-sky-700">{L('Holiday — postponed', 'إجازة — اتأجلت')}</span>}
                {r.status === 'CANCELLED' && <span className="rounded-full bg-slate-200 px-2 py-0.5 font-semibold text-slate-600">{L('Cancelled — will be made up', 'اتلغت — هتتعوّض')}</span>}
                {r.isExtra && !off && <span className="rounded-full bg-indigo-100 px-2 py-0.5 font-semibold text-indigo-700">{L('Makeup session', 'حصة تعويضية')}</span>}
                {r.mode === 'ONLINE' && !off && <span className="rounded-full bg-violet-100 px-2 py-0.5 font-semibold text-violet-700">💻 {L('Online — Join opens before it', 'أونلاين — زرار «ادخل» بيظهر قبلها')}</span>}
                {r.mode === 'RECORDED' && !off && <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-700">🎬 {L('Recorded — watch it in My lessons', 'مسجلة — اتفرج عليها في دروسي')}</span>}
                {firstOfGroup && <span className="rounded-full bg-amber-50 px-2 py-0.5 text-amber-700">{L('First session', 'أول حصة')}</span>}
                {r.sessionNumber && !off && <span className="text-slate-400">{sessionOfLabel(r.sessionNumber, r.totalSessions)}</span>}
                {!off && action?.({ groupId: r.groupId, date: r.date, status: r.status })}
              </span>
              {r.bring && !off && <p data-testid="upcoming-bring" className="basis-full text-xs text-slate-700">🎒 <span className="font-semibold">{L('Bring:', 'تجيب معاك:')}</span> {ar ? r.bring.ar : r.bring.en}</p>}
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}
