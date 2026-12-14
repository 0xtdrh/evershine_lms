'use client'

/**
 * 6-1 forms: the forms of my places + «new form» from 30+ ready templates (or empty). RBAC `forms`.
 */
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { useMutation, useQuery } from '@tanstack/react-query'
import { FileText, Plus } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlFilters } from '@/hooks/use-url-filters'
import { AccessDenied } from '@/components/AccessDenied'
import { FilterBar } from '@/components/ui/filter-bar'
import { BottomSheet } from '@/components/ui/bottom-sheet'
import { PageSkeleton } from '@/components/ui/page-skeleton'
import { Button } from '@/components/ui/button'

type Row = { id: string; slug: string; template: string; titleEn: string; titleAr: string; status: string; version: number; goal: string; answers: number; newAnswers: number; updatedAt: string }
type Tpls = { groups: Record<string, [string, string]>; templates: { key: string; group: string; icon: string; titleEn: string; titleAr: string; questions: number }[] }

const STATUS: Record<string, [string, string, string]> = {
  DRAFT: ['Draft', 'مسودة', 'bg-slate-100 text-slate-600'],
  PUBLISHED: ['Published', 'منشور', 'bg-emerald-100 text-emerald-800'],
  CLOSED: ['Closed', 'مقفول', 'bg-amber-100 text-amber-800'],
  ARCHIVED: ['Archived', 'متأرشف', 'bg-slate-100 text-slate-400'],
}

export default function FormsPage() {
  useI18n()
  const router = useRouter()
  const { can, ready } = useMyPermissions()
  const [f, setF, resetF] = useUrlFilters({ q: '', status: '' })
  const [pick, setPick] = useState(false)
  const { data, isLoading } = useQuery({ queryKey: ['forms'], queryFn: () => fetchApi<Row[]>('/api/forms'), enabled: ready && can('forms', 'read') })
  const { data: tpls } = useQuery({ queryKey: ['form-templates'], queryFn: () => fetchApi<Tpls>('/api/forms/templates'), enabled: pick })
  const make = useMutation({
    mutationFn: (template: string) => fetchApi<{ id: string }>('/api/forms', { method: 'POST', body: JSON.stringify(template === 'EMPTY' ? { titleEn: 'New form', titleAr: 'فورم جديد', fields: [], settings: {}, actions: [] } : { template }) }),
    onSuccess: (r) => router.push(`/dashboard/forms/${r.id}`),
    onError: (e: Error) => notify.error(e.message),
  })
  if (ready && !can('forms', 'read')) return <AccessDenied title={L('Forms', 'الفورمات')} message={L('You do not have access to forms.', 'مالكش صلاحية على الفورمات.')} />
  const q = f.q.trim().toLowerCase()
  const rows = (data ?? []).filter((r) => (!f.status || r.status === f.status) && (!q || `${r.titleEn} ${r.titleAr}`.toLowerCase().includes(q)))
  return (
    <div className="mx-auto max-w-5xl space-y-4 p-4 sm:p-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><FileText className="h-6 w-6 text-indigo-600" />{L('Forms', 'الفورمات')}</h1>
          <p className="text-sm text-slate-500">{L('Make any form from a template, share its link or QR, and every answer lands here.', 'اعمل أي فورم من قالب، ابعت اللينك أو الـ QR، وكل رد بيوصل هنا.')}</p>
        </div>
        {can('forms', 'create') && <Button className="gap-1.5 max-sm:w-full max-sm:h-11" onClick={() => setPick(true)}><Plus className="h-4 w-4" />{L('New form', 'فورم جديد')}</Button>}
      </div>
      <FilterBar
        search={{ value: f.q, onChange: (v) => setF({ q: v }), placeholder: L('Search forms…', 'ابحث في الفورمات…') }}
        quick={(['PUBLISHED', 'DRAFT', 'CLOSED'] as const).map((s) => ({ key: s, active: f.status === s, onClick: () => setF({ status: f.status === s ? '' : s }), label: L(STATUS[s][0], STATUS[s][1]), count: (data ?? []).filter((r) => r.status === s).length }))}
        active={f.status ? 1 : 0}
        onReset={() => resetF()}
      />
      {isLoading ? <PageSkeleton variant="cards" rows={4} title={false} /> : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 p-10 text-center text-slate-500">
          <p>{L('No forms yet.', 'لسه مفيش فورمات.')}</p>
          {can('forms', 'create') && <button type="button" onClick={() => setPick(true)} className="mt-2 font-semibold text-indigo-600 underline">{L('Make the first one from a template', 'اعمل أول واحد من قالب')}</button>}
        </div>
      ) : (
        <div className="tn-stagger grid gap-3 sm:grid-cols-2">
          {rows.map((r) => (
            <Link key={r.id} href={`/dashboard/forms/${r.id}`} className="block rounded-2xl border border-slate-200 bg-white p-4 transition hover:border-indigo-200 hover:shadow-sm active:scale-[0.99]">
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-slate-900">{L(r.titleEn || r.titleAr, r.titleAr || r.titleEn)}</p>
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[r.status]?.[2] ?? ''}`}>{L(STATUS[r.status]?.[0] ?? r.status, STATUS[r.status]?.[1] ?? r.status)}</span>
              </div>
              <p className="mt-2 text-sm text-slate-500">
                {r.answers} {L('answer(s)', 'رد')}
                {r.newAnswers > 0 && <span className="ms-2 rounded-full bg-indigo-600 px-2 py-0.5 text-xs font-bold text-white">{r.newAnswers} {L('new', 'جديد')}</span>}
              </p>
            </Link>
          ))}
        </div>
      )}

      <BottomSheet open={pick} onClose={() => setPick(false)} title={L('Start from a template', 'ابدأ من قالب')} wide>
        <div className="space-y-4">
          <button type="button" disabled={make.isPending} onClick={() => make.mutate('EMPTY')} className="flex w-full items-center gap-3 rounded-2xl border border-dashed border-slate-300 p-3 text-start active:scale-[0.99]">
            <span className="text-2xl">➕</span><span className="font-semibold text-slate-800">{L('An empty form', 'فورم فاضي')}</span>
          </button>
          {!tpls ? <PageSkeleton variant="list" rows={4} title={false} /> : Object.entries(tpls.groups).map(([g, [en, ar]]) => (
            <div key={g} className="space-y-2">
              <p className="text-sm font-bold text-slate-500">{L(en, ar)}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {tpls.templates.filter((t) => t.group === g).map((t) => (
                  <button key={t.key} type="button" disabled={make.isPending} onClick={() => make.mutate(t.key)} className="flex min-h-14 items-center gap-3 rounded-2xl border border-slate-200 bg-white p-3 text-start transition hover:border-indigo-300 active:scale-[0.99]">
                    <span className="text-2xl">{t.icon}</span>
                    <span className="min-w-0">
                      <span className="block truncate font-semibold text-slate-900">{L(t.titleEn, t.titleAr)}</span>
                      <span className="block text-xs text-slate-500">{L(`${t.questions} question(s)`, arCount(t.questions, AR_NOUN.question))}</span>
                    </span>
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      </BottomSheet>
    </div>
  )
}
