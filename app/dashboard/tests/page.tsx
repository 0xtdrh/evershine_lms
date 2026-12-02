'use client'

/** 6-6: the tests — «choose a track» and «placement» — list + new from a sample. RBAC tests. */
import Link from 'next/link'
import { useMutation, useQuery } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageSkeleton } from '@/components/ui/page-skeleton'

type Row = { id: string; kind: 'TRACK' | 'LEVEL'; slug: string; titleEn: string; titleAr: string; status: string; finished: number }
const TEST_STATUS: Record<string, [string, string, string]> = { DRAFT: ['Draft', 'مسودة', 'bg-slate-100 text-slate-600'], PUBLISHED: ['Published', 'منشور', 'bg-emerald-100 text-emerald-700'], CLOSED: ['Closed', 'مقفول', 'bg-rose-100 text-rose-700'] }

export default function TestsPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const { data, isLoading } = useQuery({ queryKey: ['tests'], queryFn: () => fetchApi<Row[]>('/api/tests'), enabled: ready && can('tests', 'read') })
  const create = useMutation({
    mutationFn: (kind: 'TRACK' | 'LEVEL') => fetchApi<{ id: string }>('/api/tests', { method: 'POST', body: JSON.stringify({ kind }) }),
    onSuccess: (x) => { window.location.href = `/dashboard/tests/${x.id}` },
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('tests', 'read')) return <AccessDenied title={L('Tests', 'الاختبارات')} message={L('You do not have access.', 'مالكش صلاحية.')} />
  return (
    <div className="mx-auto max-w-4xl space-y-4 p-4 sm:p-6">
      <div>
        <h1 className="text-xl font-bold text-slate-900">{L('Tests', 'الاختبارات')}</h1>
        <p className="text-sm text-slate-500">{L('«Which track suits my child?» and the placement test. The real questions come after the curriculum update; the samples show how it works.', '«أنهي مسار يناسب ابني؟» واختبار تحديد المستوى. الأسئلة الحقيقية بعد تحديث المنهج؛ النماذج بتوريك إزاي بيشتغل.')}</p>
      </div>
      {can('tests', 'create') && (
        <div className="grid gap-2 sm:grid-cols-2">
          <button type="button" disabled={create.isPending} onClick={() => create.mutate('TRACK')} className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-dashed border-indigo-200 bg-white px-4 text-start"><span className="text-2xl">🧭</span><span><b className="text-slate-900">{L('New track test', 'اختبار اختيار مسار جديد')}</b><br /><span className="text-xs text-slate-500">{L('Points for each track; the most points wins', 'نقط لكل مسار؛ اللي ياخد أكتر يكسب')}</span></span><Plus className="ms-auto h-5 w-5 text-indigo-600" /></button>
          <button type="button" disabled={create.isPending} onClick={() => create.mutate('LEVEL')} className="flex min-h-14 items-center gap-3 rounded-2xl border-2 border-dashed border-indigo-200 bg-white px-4 text-start"><span className="text-2xl">🎯</span><span><b className="text-slate-900">{L('New placement test', 'اختبار تحديد مستوى جديد')}</b><br /><span className="text-xs text-slate-500">{L('Gets harder step by step, stops early', 'بيصعب واحدة واحدة ويقف بدري')}</span></span><Plus className="ms-auto h-5 w-5 text-indigo-600" /></button>
        </div>
      )}
      {isLoading ? <PageSkeleton variant="list" rows={3} title={false} /> : !data?.length ? <p className="py-10 text-center text-sm text-slate-400">{L('No test yet.', 'لسه مفيش اختبارات.')}</p> : (
        <div className="tn-stagger grid gap-2">
          {data.map((t) => (
            <Link key={t.id} href={`/dashboard/tests/${t.id}`} className="flex items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 shadow-sm">
              <span className="text-2xl">{t.kind === 'TRACK' ? '🧭' : '🎯'}</span>
              <span className="min-w-0 flex-1"><b className="block truncate text-slate-900">{L(t.titleEn || t.titleAr, t.titleAr || t.titleEn)}</b><span className="text-xs text-slate-500" dir="ltr">/t/{t.slug}</span></span>
              <span className="text-xs text-slate-500">{L(`${t.finished} done`, `${t.finished} خلّصوا`)}</span>
              <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${TEST_STATUS[t.status]?.[2]}`}>{L(TEST_STATUS[t.status]?.[0] ?? t.status, TEST_STATUS[t.status]?.[1] ?? t.status)}</span>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
