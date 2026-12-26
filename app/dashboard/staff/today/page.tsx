'use client'

/** S2682: «Who works today» — everybody of today (sessions, leave, absence, stand-in) and the month at a glance. */
import Link from 'next/link'
import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { CalendarDays } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arDay, cairoToday } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { statusName } from '@/lib/i18n/status'
import { roleName } from '@/lib/admin/permission-labels'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { DateInput } from '@/components/ui/date-input'
import { MonthInput } from '@/components/ui/month-input'
import { ListEmpty } from '@/components/ui/list-empty'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { monthEnd } from '@/lib/payroll/rules'
import type { staffDays } from '@/lib/staff/today'

type Data = Omit<Awaited<ReturnType<typeof staffDays>>, 'people'> & { people: (Omit<Awaited<ReturnType<typeof staffDays>>['people'][number], 'seenAt'> & { seenAt: string | null })[] }
type Session = { groupId: string; date: string; time: string; status: string; teacherId: string | null; teacherAbsent: boolean; substitute: { name: string; confirmed: boolean } | null }

export default function StaffTodayPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  if (ready && !can('users', 'read')) return <AccessDenied />
  return (
    <PageFrame>
      <PageHeader icon={CalendarDays} title={L('Who works today', 'مين شغال النهارده')} help={L('Who is here, who is away, who stands in, and whose session needs a substitute.', 'مين موجود، مين غايب أو إجازة، مين نايب عن مين، وأنهي حصة محتاجة بديل.')}
        more={[...(can('leaves', 'approve') ? [{ label: L('Leave requests', 'طلبات الإجازة'), href: '/dashboard/leaves' }] : []), ...(can('teacher_absences', 'approve') ? [{ label: L('Instructor absences', 'غياب المدربين'), href: '/dashboard/absence-requests' }] : [])]} />
      <Tabs value={tab ?? 'day'} onValueChange={setTab}>
        <TabsList><TabsTrigger value="day">{L('Day', 'اليوم')}</TabsTrigger><TabsTrigger value="month">{L('Month', 'الشهر')}</TabsTrigger></TabsList>
        <TabsContent value="day" className="pt-3"><Day /></TabsContent>
        <TabsContent value="month" className="pt-3"><Month /></TabsContent>
      </Tabs>
    </PageFrame>
  )
}

function Day() {
  const ar = useI18n().locale === 'ar'
  const [day, setDay] = useState(cairoToday)
  const { data, isError, refetch } = useQuery({ queryKey: ['staff-days', day, day], queryFn: () => fetchApi<Data>(`/api/staff/today?from=${day}&to=${day}`) })
  const { data: cal } = useQuery({ queryKey: ['home-today-sessions', day], queryFn: () => fetchApi<{ sessions: Session[]; groups: { id: string; label: string; teacher: { id: string } | null }[] }>(`/api/groups/schedule?from=${day}&to=${day}`), staleTime: 60_000 })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  const label = (id: string) => cal?.groups.find((g) => g.id === id)?.label ?? ''
  const rows = (data?.people ?? []).map((p) => {
    const mine = p.teacherId ? (cal?.sessions ?? []).filter((s) => (s.teacherId ?? cal?.groups.find((g) => g.id === s.groupId)?.teacher?.id) === p.teacherId && s.status !== 'CANCELLED') : []
    const own = p.teacherId ? (cal?.sessions ?? []).filter((s) => s.teacherAbsent && cal?.groups.find((g) => g.id === s.groupId)?.teacher?.id === p.teacherId) : []
    const away = data!.away.find((a) => a.userId === p.id && !a.waiting && a.type !== 'ONE_SESSION')
    return { p, mine, away, uncovered: own.filter((s) => !s.substitute).length, deputy: data!.deputies.find((d) => d.userId === p.id), waiting: data!.away.some((a) => a.userId === p.id && a.waiting), unmarked: mine.filter((s) => s.status === 'MISSING').length }
  })
  const rank = (r: (typeof rows)[number]) => (r.uncovered ? 0 : r.unmarked ? 1 : r.away ? 2 : r.mine.length ? 3 : 4)
  rows.sort((a, b) => rank(a) - rank(b) || (a.mine[0]?.time ?? '99').localeCompare(b.mine[0]?.time ?? '99'))
  const away = rows.filter((r) => r.away).length
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-3"><div className="w-44"><DateInput value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        {data && <p className="text-sm text-slate-600">{L(`${rows.length - away} at work · ${away} away`, `${rows.length - away} شغالين · ${away} مش موجودين`)}</p>}</div>
      {!data && <Skeleton className="h-40 w-full rounded-2xl" />}
      {data && !rows.length && <ListEmpty title={L('Nobody here', 'مفيش حد هنا')} />}
      <div className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">{rows.map((r) => (
        <Link key={r.p.id} href={`/dashboard/staff/${r.p.id}`} className={`rounded-2xl border bg-white p-3 text-sm ${r.uncovered ? 'border-rose-300' : 'border-slate-200'}`} data-testid="day-person">
          <div className="flex items-start justify-between gap-2"><div className="min-w-0"><p className="truncate font-bold text-slate-900">{r.p.name}</p><p className="truncate text-xs text-slate-600">{r.p.title ? (ar ? r.p.title.nameAr : r.p.title.nameEn) : roleName(r.p.role, ar)} · {r.p.allPlaces ? L('all branches', 'كل الفروع') : r.p.places.join('، ')}</p></div>
            {r.away ? <StatusPill tone="off">{r.away.kind === 'LEAVE' ? (r.away.type ? statusName(r.away.type) : L('On leave', 'إجازة')) : L('Absent', 'غايب')}</StatusPill> : r.mine.length ? <StatusPill tone="good">{L(`${r.mine.length} session(s)`, arCount(r.mine.length, AR_NOUN.session))}</StatusPill> : null}</div>
          {r.uncovered > 0 && <p className="mt-1 font-semibold text-rose-700">{L(`${r.uncovered} session(s) with no substitute`, `${arCount(r.uncovered, AR_NOUN.session)} من غير بديل`)}</p>}
          {r.mine.length > 0 && <p className="mt-1 text-slate-700">{r.mine.map((s) => `${s.time} ${label(s.groupId)}`).join(' · ')}</p>}
          {r.unmarked > 0 && <p className="mt-1 text-amber-800">{L('Attendance not taken yet', 'الحضور لسه مااتسجلش')}</p>}
          {r.deputy && <p className="mt-1 text-slate-600">{L('Stand-in', 'النايب')}: {r.deputy.deputy}</p>}
          {r.waiting && <p className="mt-1 text-slate-600">{L('A request waits for a decision', 'ليه طلب مستني قرار')}</p>}
          {day === data?.today && r.p.seenAt && <p className="mt-1 text-xs text-slate-500">{L('Opened the system', 'فتح السيستم')} {new Date(r.p.seenAt).toLocaleTimeString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', hour: '2-digit', minute: '2-digit' })}</p>}
        </Link>))}</div>
    </div>
  )
}

function Month() {
  const ar = useI18n().locale === 'ar'
  const [ym, setYm] = useState(() => cairoToday().slice(0, 7)), from = `${ym}-01`, to = monthEnd(ym)
  const { data, isError, refetch } = useQuery({ queryKey: ['staff-days', from, to], queryFn: () => fetchApi<Data>(`/api/staff/today?from=${from}&to=${to}`) })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  const days = Array.from({ length: Number(to.slice(8)) }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`)
  const rows = (data?.people ?? []).filter((p) => data!.away.some((a) => a.userId === p.id))
  return (
    <div className="space-y-3">
      <MonthInput value={ym} onChange={setYm} className="h-11 w-44" />
      {!data && <Skeleton className="h-40 w-full rounded-2xl" />}
      {data && !rows.length && <ListEmpty title={L('Nobody is away this month', 'محدش إجازة ولا غايب الشهر ده')} />}
      <ul className="space-y-2">{rows.map((p) => (
        <li key={p.id} className="rounded-2xl border border-slate-200 bg-white p-3">
          <p className="mb-2 text-sm font-bold text-slate-900">{p.name}</p>
          <div className="grid gap-px" style={{ gridTemplateColumns: `repeat(${days.length}, minmax(0, 1fr))` }} aria-hidden>{days.map((d) => { const a = data!.away.find((x) => x.userId === p.id && x.from <= d && x.to >= d); return <span key={d} className={`h-6 rounded-sm ${a ? (a.waiting ? 'bg-amber-300' : a.kind === 'LEAVE' ? 'bg-sky-500' : 'bg-rose-500') : d === data!.today ? 'bg-slate-300' : 'bg-slate-100'}`} /> })}</div>
          <p className="mt-2 text-xs text-slate-600">{data!.away.filter((a) => a.userId === p.id).map((a) => `${a.kind === 'LEAVE' ? (a.type ? statusName(a.type) : L('Leave', 'إجازة')) : L('Absence', 'غياب')} ${ar ? arDay(a.from) : a.from}${a.to !== a.from ? ` ← ${ar ? arDay(a.to) : a.to}` : ''}${a.waiting ? ` (${L('waiting', 'مستني')})` : ''}`).join(' · ')}</p>
        </li>))}</ul>
      <p className="flex flex-wrap gap-3 text-xs text-slate-600">{([['bg-sky-500', L('Leave', 'إجازة')], ['bg-rose-500', L('Absence', 'غياب')], ['bg-amber-300', L('Waits for a decision', 'مستني قرار')]] as const).map(([c, t]) => <span key={t} className="flex items-center gap-1"><i className={`h-3 w-3 rounded-sm ${c}`} />{t}</span>)}</p>
    </div>
  )
}
