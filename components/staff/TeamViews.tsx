'use client'

/** The team in two more views: who manages whom, and what stops when one person is away (S2730). */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { roleName } from '@/lib/admin/permission-labels'
import { ListEmpty } from '@/components/ui/list-empty'
import { Skeleton } from '@/components/ui/skeleton'

type P = { id: string; name: string; role: string; title: { nameEn: string; nameAr: string } | null; manager: { id: string; name: string } | null }

export function Structure() {
  const ar = useI18n().locale === 'ar'
  const { data, isError, refetch } = useQuery({ queryKey: ['staff', 'status=ACTIVE'], queryFn: () => fetchApi<P[]>('/api/staff?status=ACTIVE') })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return <Skeleton className="h-40 w-full rounded-2xl" />
  const ids = new Set(data.map((p) => p.id)), of = (id: string | null) => data.filter((p) => (id ? p.manager?.id === id : !p.manager || !ids.has(p.manager.id)))
  const Node = ({ p, depth }: { p: P; depth: number }) => {
    const under = depth < 8 ? of(p.id) : []
    return <li><Link href={`/dashboard/staff/${p.id}`} className="flex min-h-11 flex-wrap items-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm"><b className="text-slate-900">{p.name}</b><span className="text-xs text-slate-600">{p.title ? (ar ? p.title.nameAr : p.title.nameEn) : roleName(p.role, ar)}</span>{under.length > 0 && <span className="ms-auto text-xs text-slate-500">{L(`${under.length} under him`, `${under.length} تحت إدارته`)}</span>}</Link>
      {under.length > 0 && <ul className="ms-3 mt-2 space-y-2 border-s-2 border-slate-200 ps-3">{under.map((c) => <Node key={c.id} p={c} depth={depth + 1} />)}</ul>}</li>
  }
  const tops = of(null).sort((a, b) => of(b.id).length - of(a.id).length)
  return <div className="space-y-2" data-testid="team-structure"><p className="text-sm text-slate-600">{L('Set the direct manager on each person’s page.', 'المدير المباشر بيتحدد من صفحة كل موظف.')}</p><ul className="space-y-2">{tops.map((p) => <Node key={p.id} p={p} depth={0} />)}</ul></div>
}

type Stop = { id: string; name: string; role: string; hasDeputy: boolean; jobs: { key: string; kind: string; en: string; ar: string }[] }
export function WhatStops() {
  const ar = useI18n().locale === 'ar'
  const { data, isError, refetch } = useQuery({ queryKey: ['staff-only-one'], queryFn: () => fetchApi<Stop[]>('/api/staff/only-one') })
  if (isError) return <ListEmpty title="" failed onRetry={() => refetch()} />
  if (!data) return <Skeleton className="h-40 w-full rounded-2xl" />
  return (
    <div className="space-y-3" data-testid="what-stops">
      <p className="text-sm text-slate-600">{L('Work that only one person can do. Give a second person the permission, or choose a stand-in before a leave.', 'شغل محدش يقدر يعمله غير شخص واحد. ادّي الصلاحية لحد تاني، أو اختار نايب قبل الإجازة.')}</p>
      {!data.length && <ListEmpty title={L('Nothing stops: every job has a second person', 'مفيش حاجة هتقف: كل شغل ليه شخص تاني')} />}
      <div className="grid gap-3 md:grid-cols-2">{data.map((p) => (
        <section key={p.id} className="rounded-2xl border border-slate-200 bg-white p-3 text-sm"><div className="flex flex-wrap items-center justify-between gap-2"><Link href={`/dashboard/staff/${p.id}`} className="font-bold text-slate-900 hover:underline">{L(`If ${p.name} is away`, `لو ${p.name} غاب`)}</Link><span className="text-xs text-slate-600">{p.hasDeputy ? L('has a stand-in', 'ليه نايب') : L(`${p.jobs.length} thing(s) stop`, `${arCount(p.jobs.length, AR_NOUN.task)} هتقف`)}</span></div>
          <ul className="mt-2 list-disc space-y-1 ps-5 text-slate-700">{p.jobs.slice(0, 12).map((j) => <li key={j.key}>{ar ? j.ar : j.en}</li>)}{p.jobs.length > 12 && <li>+{p.jobs.length - 12}</li>}</ul></section>))}</div>
    </div>
  )
}
