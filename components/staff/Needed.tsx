'use client'

/** S2733: groups with nobody to teach them, and queues that no instructor of the place can teach. */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { dayName, L, useI18n } from '@/lib/i18n/client'
import { arDay } from '@/lib/dates/cairo'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { ListEmpty } from '@/components/ui/list-empty'
import { Skeleton } from '@/components/ui/skeleton'
import { StatusPill } from '@/components/ui/status-pill'
import type { needed } from '@/lib/teachers/needed'

const box = 'rounded-2xl border border-slate-200 bg-white p-4 text-sm'
export function Needed() {
  const ar = useI18n().locale === 'ar'
  const { data, isError, refetch } = useQuery({ queryKey: ['needed'], queryFn: () => fetchApi<Awaited<ReturnType<typeof needed>>>('/api/staff/needed') })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return <Skeleton className="h-40 w-full rounded-2xl" />
  if (!data.groups.length && !data.waiting.length) return <ListEmpty title={L('Every group has an instructor', 'كل جروب معاه مدرب')} hint={L('A group with nobody, or whose instructor has a last day, shows up here.', 'أي جروب من غير مدرب، أو مدربه ليه آخر يوم، هيظهر هنا.')} />
  return (
    <div className="space-y-3" data-testid="needed">
      {data.waiting.length > 0 && <section className={box}><h2 className="mb-1 font-bold text-slate-900">{L('Children waiting and nobody can teach it here', 'أطفال مستنيين ومفيش حد في المكان يدرّس المستوى')}</h2>
        <ul className="divide-y divide-slate-100">{data.waiting.map((w) => <li key={w.key} className="flex flex-wrap items-center justify-between gap-2 py-2"><span className="text-slate-800">{w.level} · {w.place}</span><StatusPill tone="wait">{L(`${w.children} waiting`, `${arCount(w.children, AR_NOUN.child)} مستنيين`)}</StatusPill></li>)}</ul>
        <Link href="/dashboard/staff?tab=hiring" className="inline-flex min-h-11 items-center font-semibold text-sky-700">{L('Look at the candidates', 'شوف المتقدمين')}</Link></section>}
      <ul className="grid gap-3 lg:grid-cols-2">{data.groups.map((g) => (
        <li key={g.id} className={box}>
          <div className="flex flex-wrap items-start justify-between gap-2"><div><p className="font-bold text-slate-900">{g.label}</p><p className="text-xs text-slate-600">{[g.level, g.place].filter(Boolean).join(' · ')}</p></div>
            {g.leaving ? <StatusPill tone="wait">{L(`${g.leaving.name} leaves ${g.leaving.lastDay}`, `${g.leaving.name} آخر يوم ${arDay(g.leaving.lastDay)}`)}</StatusPill> : <StatusPill tone="bad">{L('Nobody', 'مفيش مدرب')}</StatusPill>}</div>
          <p className="mt-1 text-slate-700">{g.slots.map((s) => `${dayName(s.dayOfWeek)} ${s.time}`).join('، ')}</p>
          {!g.candidates.length ? <p className="mt-2 rounded-xl bg-amber-50 px-3 py-2 text-amber-900">{L('Nobody here can teach this level: hire, or write who can on his file.', 'مفيش حد هنا يقدر يدرّس المستوى ده: عيّن حد، أو اكتب في ملف المدرب إنه يقدر.')}</p>
            : <ul className="mt-2 space-y-1">{g.candidates.map((c) => <li key={c.teacherId} className="flex flex-wrap items-center justify-between gap-2"><Link href={`/dashboard/staff/${c.userId}`} className="font-semibold text-slate-900">{c.name}</Link><span className={`text-xs ${c.why ? 'text-slate-600' : 'font-semibold text-emerald-700'}`}>{c.why ? (ar ? c.why.ar : c.why.en) : L('Free at these times', 'فاضي في المواعيد دي')}</span></li>)}</ul>}
          <Link href={`/dashboard/groups?group=${g.id}`} className="mt-1 inline-flex min-h-11 items-center font-semibold text-sky-700">{L('Open the group and choose', 'افتح الجروب واختار')}</Link>
        </li>))}</ul>
    </div>
  )
}
