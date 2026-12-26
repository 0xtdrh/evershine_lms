'use client'

/**
 * S329 (screens batch 3-ب, owner 4/12): «Today's sessions» on the home page — the groups that have a session today, whether
 * the attendance is taken, and a «Take attendance» button on each. Instructors: their own groups and the ones they cover;
 * staff: their places (GET /api/groups/schedule, the same maths as the calendar). Nothing allowed → nothing shown.
 */
import { AR_NOUN, arCount } from '@/lib/i18n/plural'
import Link from 'next/link'
import { useEffect } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays, CheckCircle2, ClipboardCheck } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { cairoToday } from '@/lib/dates/cairo'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { saveLastSessions } from '@/lib/db/last-seen'
import { sessionOfLabel } from '@/lib/groups/session-label'

const TAKEN = 'inline-flex min-h-10 shrink-0 items-center gap-1 rounded-xl border border-emerald-300 bg-white px-3 text-xs font-semibold text-emerald-700 hover:bg-emerald-50'

type S = { groupId: string; date: string; time: string; status: string; sessionNumber: number | null; totalSessions: number; teacherName: string | null; substitute: { name: string; confirmed: boolean } | null; teacherAbsent: boolean }
type G = { id: string; label: string; studentCount: number; campus?: { name: string } | null }

const SHOWN = 8

/** S482: `onPick` = used ON the attendance screen — a tap opens that group's sheet there instead of a link */
export function TodaySessions({ teacher = false, onPick }: { teacher?: boolean; onPick?: (groupId: string) => void }) {
  useI18n()
  const { can, ready } = useMyPermissions()
  const day = cairoToday()
  const allowed = teacher || (ready && can('class_sections', 'read'))
  const q = useQuery({
    queryKey: ['home-today-sessions', day],
    queryFn: () => fetchApi<{ sessions: S[]; groups: G[] }>(`/api/groups/schedule?from=${day}&to=${day}`),
    enabled: allowed,
    staleTime: 60_000,
  })
  // S336: kept on this device for the «system not available» page (time + group name only)
  useEffect(() => {
    if (!q.data) return
    const names = new Map(q.data.groups.map((g) => [g.id, g.label]))
    saveLastSessions(q.data.sessions.filter((s) => s.date === day && s.status !== 'CANCELLED' && s.status !== 'HOLIDAY').map((s) => ({ time: s.time, label: names.get(s.groupId) ?? '—' })))
  }, [q.data, day])
  if (!allowed || q.isError) return null
  const groups = new Map((q.data?.groups ?? []).map((g) => [g.id, g]))
  const sessions = (q.data?.sessions ?? []).filter((s) => s.date === day)
  const mayMark = teacher || can('attendance', 'create')
  const taken = sessions.filter((s) => s.status === 'HELD').length
  const live = sessions.filter((s) => s.status !== 'CANCELLED' && s.status !== 'HOLIDAY')
  const href = (id: string) => `${teacher ? '/dashboard/teacher/attendance' : '/dashboard/attendance/sections'}?classSectionId=${id}`

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" data-testid={onPick ? 'attendance-today-sessions' : 'home-today-sessions'}>
      <div className="mb-3 flex items-center gap-2">
        <CalendarDays className="h-5 w-5 text-sky-600" />
        <h2 className="flex-1 font-bold text-slate-900">{teacher ? L('My sessions today', 'حصصي النهارده') : L('Today’s sessions', 'حصص النهارده')}</h2>
        {!!live.length && <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-semibold text-slate-600" data-testid="home-sessions-taken">{L(`attendance ${taken} of ${live.length}`, `الحضور ${taken} من ${live.length}`)}</span>}
      </div>
      {q.isLoading ? (
        <div className="space-y-2">{[0, 1].map((i) => <div key={i} className="h-14 animate-pulse rounded-xl bg-slate-100" />)}</div>
      ) : !sessions.length ? (
        <p className="py-3 text-center text-sm text-slate-500">{L('No sessions today.', 'مفيش حصص النهارده.')}</p>
      ) : (
        <ul className="space-y-2">
          {sessions.slice(0, SHOWN).map((s) => {
            const g = groups.get(s.groupId)
            const off = s.status === 'CANCELLED' || s.status === 'HOLIDAY'
            const done = s.status === 'HELD'
            return (
              <li key={`${s.groupId}-${s.time}`} data-session={s.groupId} className={`flex flex-wrap items-center gap-x-3 gap-y-2 rounded-xl border p-2.5 ${done ? 'border-emerald-200 bg-emerald-50/50' : off ? 'border-slate-100 bg-slate-50 opacity-70' : 'border-slate-200'}`}>
                <span className="w-12 shrink-0 text-center font-mono text-sm font-bold text-slate-700" dir="ltr">{s.time}</span>
                <span className="min-w-0 flex-1 max-sm:basis-[calc(100%-4.5rem)]">
                  <span className="block truncate text-sm font-semibold text-slate-900" dir="auto">{g?.label ?? '—'}</span>
                  <span className="block truncate text-xs text-slate-500">
                    {s.sessionNumber ? sessionOfLabel(s.sessionNumber, s.totalSessions) : L('first session', 'أول حصة')}
                    {g ? ` · ${L(`${g.studentCount} students`, arCount(g.studentCount, AR_NOUN.student))}` : ''}
                    {!teacher && s.teacherName ? ` · ${s.teacherName}` : ''}
                    {s.substitute ? ` · ${L('substitute', 'بديل')} ${s.substitute.name}` : s.teacherAbsent ? ` · ${L('instructor absent', 'المدرب غايب')}` : ''}
                  </span>
                </span>
                {off ? (
                  <span className="shrink-0 rounded-full bg-slate-200 px-2 py-0.5 text-xs text-slate-600">{s.status === 'HOLIDAY' ? L('Holiday', 'إجازة') : L('Cancelled', 'ملغية')}</span>
                ) : done ? (
                  // S2545: «taken» was a dead word — the instructor had to search the group again for the marks, the report or a correction
                  mayMark ? (onPick
                    ? <button type="button" onClick={() => onPick(s.groupId)} data-testid="open-taken" className={TAKEN}><CheckCircle2 className="h-4 w-4" />{L('Taken · open', 'اتاخد · افتح')}</button>
                    : <Link href={href(s.groupId)} data-testid="open-taken" className={TAKEN}><CheckCircle2 className="h-4 w-4" />{L('Taken · open', 'اتاخد · افتح')}</Link>)
                  : <span className="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-emerald-700"><CheckCircle2 className="h-4 w-4" />{L('Taken', 'اتاخد')}</span>
                ) : mayMark ? (
                  onPick ? (
                  <button type="button" onClick={() => onPick(s.groupId)} data-testid="pick-session" className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-emerald-600 max-sm:w-full px-3 text-xs font-semibold text-white hover:bg-emerald-700"><ClipboardCheck className="h-4 w-4" />{L('Take attendance', 'خد الحضور')}</button>
                ) : (
                  <Link href={href(s.groupId)} className="inline-flex min-h-10 shrink-0 items-center justify-center gap-1 rounded-xl bg-emerald-600 max-sm:w-full px-3 text-xs font-semibold text-white hover:bg-emerald-700"><ClipboardCheck className="h-4 w-4" />{L('Take attendance', 'خد الحضور')}</Link>
                )
                ) : (
                  <span className="shrink-0 text-xs text-amber-700">{L('Not taken yet', 'لسه ماتاخدش')}</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
      {sessions.length > SHOWN && (
        <Link href="/dashboard/schedule" className="mt-2 block text-center text-xs font-semibold text-sky-700">{L(`All ${sessions.length} sessions in the calendar`, `كل الـ ${arCount(sessions.length, AR_NOUN.session)} في الجدول`)}</Link>
      )}
    </section>
  )
}
