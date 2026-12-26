'use client'

/** S2735–S2746: family packages — the list (drafts first), side by side, what we owe the children, the report, settings (with makeup sessions). */
import { useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useSession } from 'next-auth/react'
import { Copy, Package, Pencil, Plus, Trash2 } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L, useI18n } from '@/lib/i18n/client'
import { arCount, AR_NOUN } from '@/lib/i18n/plural'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ListEmpty } from '@/components/ui/list-empty'
import { StatusPill } from '@/components/ui/status-pill'
import { Button } from '@/components/ui/button'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { ask } from '@/components/ui/confirm-dialog'
import { featureText, SCOPE_LABEL, STATUS_LABEL, TEMPLATES, type FamilyPackageSettings, type PackageScope } from '@/lib/family-packages/rules'
import type { PackageRow } from '@/lib/family-packages/engine'
import { PackageEditor } from '@/components/family-packages/PackageEditor'
import { PackageCompare } from '@/components/family-packages/PackageCompare'
import { PackageTasks } from '@/components/family-packages/PackageTasks'
import { PackageReport, PackageSettings } from '@/components/family-packages/PackageReportSettings'
import { packageName, TONE } from '@/components/family-packages/PackagePick'

type Row = PackageRow & { scopeName: string | null; children: number; freeLeft: number }
type Data = { packages: Row[]; canCost: boolean; settings: FamilyPackageSettings }

export default function FamilyPackagesPage() {
  useI18n()
  const qc = useQueryClient()
  const { can, ready } = useMyPermissions()
  const role = useSession().data?.user?.role
  const [tab, setTab] = useUrlTab()
  const [edit, setEdit] = useState<Partial<PackageRow> | 'NEW' | null>(null)
  const { data, isLoading, isError, refetch } = useQuery({ queryKey: ['family-packages'], queryFn: () => fetchApi<Data>('/api/family-packages'), enabled: can('family_packages', 'read') })
  const refresh = () => qc.invalidateQueries({ queryKey: ['family-packages'] })
  const act = async (fn: () => Promise<unknown>) => { try { await fn(); notify.success(L('Done', 'تم')) } catch (e) { notify.error((e as Error).message) } void refresh() }
  const setStatus = async (p: Row, status: 'PUBLISHED' | 'CLOSED' | 'DRAFT') => {
    const q = status === 'PUBLISHED' ? L(`Open ${p.name} for families? They will see it when booking.`, `تفتح «${p.nameAr || p.name}» للعيلات؟ هتظهر لهم في الحجز.`) : status === 'CLOSED' ? L(`Close ${p.name} for new children? Those already on it stay.`, `تقفل «${p.nameAr || p.name}» للجداد؟ اللي مشتركين فيها هيكمّلوا.`) : L('Back to a draft?', 'ترجّعها مسودة؟')
    if (await ask(q)) await act(() => fetchApi(`/api/family-packages/${p.id}`, { method: 'PATCH', body: JSON.stringify({ status }) }))
  }
  const seed = () => act(async () => { for (const t of TEMPLATES) await fetchApi('/api/family-packages', { method: 'POST', body: JSON.stringify(t) }) })
  const rows = [...(data?.packages ?? [])].sort((a, b) => ['PUBLISHED', 'DRAFT', 'CLOSED'].indexOf(a.status) - ['PUBLISHED', 'DRAFT', 'CLOSED'].indexOf(b.status))
  const create = can('family_packages', 'create'), approve = can('family_packages', 'approve')

  if (ready && role && role !== 'TEACHER' && !can('family_packages', 'read')) return <AccessDenied />
  // an instructor sees only what he owes his children (no prices)
  if (ready && !can('family_packages', 'read')) return <PageFrame><PageHeader icon={Package} title={L('Promised in the packages', 'من باقات الأطفال')} help={L('Mark each one when you do it.', 'علّم على كل حاجة لما تعملها.')} /><PackageTasks /></PageFrame>

  return (
    <PageFrame phoneBar={create}>
      <PageHeader icon={Package} title={L('Family packages', 'باقات العائلات')} help={L('Write a package, compare it, then open it. The system keeps its promises: group size, makeup sessions, reports and calls.', 'اكتب الباقة وقارنها وبعدين افتحها. السيستم بينفّذ اللي فيها: عدد الجروب، التعويض، التقارير والمكالمات.')}
        primary={{ label: L('New package', 'باقة جديدة'), icon: Plus, onClick: () => setEdit('NEW'), hidden: !create }} />
      <Tabs value={tab ?? 'list'} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="list">{L('Packages', 'الباقات')}</TabsTrigger>
          {data?.canCost && rows.length > 0 && <TabsTrigger value="compare">{L('Side by side', 'مقارنة')}</TabsTrigger>}
          <TabsTrigger value="tasks">{L('Promised to children', 'اللي علينا للأطفال')}</TabsTrigger>
          <TabsTrigger value="report">{L('Report', 'التقرير')}</TabsTrigger>
          {approve && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="list" className="space-y-3 pt-3">
          {isError ? <ListEmpty title="" failed onRetry={() => refetch()} /> : !isLoading && !rows.length && (
            <ListEmpty icon={Package} title={L('No packages yet', 'مفيش باقات لسه')} hint={L('Families book at the normal price until a package is open. Start from two drafts (Basic and Plus) and change what you like.', 'العيلات بتحجز بالسعر العادي لحد ما تفتح باقة. ابدأ من مسودتين (Basic و Plus) وغيّر اللي يعجبك.')} action={create ? { label: L('Start from the drafts', 'ابدأ من المسودتين'), onClick: seed, icon: Copy } : null} />
          )}
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {rows.map((p) => (
              <article key={p.id} className={`flex flex-col gap-2 rounded-2xl border-2 p-3 ${TONE[p.color] ?? TONE.sky}`} data-testid="package-row">
                <header className="flex items-start justify-between gap-2"><h2 className="text-lg font-bold text-slate-900">{packageName(p)}</h2><StatusPill tone={p.status === 'PUBLISHED' ? 'good' : p.status === 'DRAFT' ? 'wait' : 'off'}>{L(STATUS_LABEL[p.status as 'DRAFT'].en, STATUS_LABEL[p.status as 'DRAFT'].ar)}</StatusPill></header>
                <p className="text-sm text-slate-900"><b dir="ltr">{p.monthly.toLocaleString('en-US')}</b> {L('EGP a month', 'ج.م في الشهر')}{p.levelPct !== null && <span className="text-xs text-slate-600"> · {L(`whole level ${p.levelPct}% less`, `المستوى كله أقل ${p.levelPct}%`)}</span>}</p>
                <p className="text-xs text-slate-600">{L(SCOPE_LABEL[p.scopeType as PackageScope].en, SCOPE_LABEL[p.scopeType as PackageScope].ar)}{p.scopeName ? `: ${p.scopeName}` : ''}</p>
                <ul className="flex-1 list-disc space-y-0.5 ps-5 text-sm text-slate-800">{p.features.map((f) => { const t = featureText(f); return <li key={f.key === 'FREE' ? f.id : f.key}>{L(t.en, t.ar)}</li> })}</ul>
                <p className="text-xs text-slate-600">{L(`${p.children} children on it`, p.children ? `عليها ${arCount(p.children, AR_NOUN.student)}` : 'لسه محدش عليها')}{p.freeLeft > 0 && ` · ${L(`${p.freeLeft} free seat(s) to give`, `فيه ${p.freeLeft} مقعد مجاني لسه ما اتوزّعش`)}`}</p>
                {(create || approve) && <div className="flex flex-wrap gap-2">
                  {approve && p.status !== 'PUBLISHED' && <Button size="sm" className="h-10" onClick={() => setStatus(p, 'PUBLISHED')}>{L('Open it', 'افتحها')}</Button>}
                  {approve && p.status === 'PUBLISHED' && <Button size="sm" variant="outline" className="h-10 bg-white" onClick={() => setStatus(p, 'CLOSED')}>{L('Close it', 'اقفلها')}</Button>}
                  {create && <Button size="sm" variant="outline" className="h-10 gap-1 bg-white" onClick={() => setEdit(p)}><Pencil className="h-3.5 w-3.5" aria-hidden />{L('Edit', 'عدّل')}</Button>}
                  {create && <Button size="sm" variant="ghost" className="h-10 gap-1" onClick={() => setEdit({ ...p, id: undefined, status: 'DRAFT', name: `${p.name} 2`, nameAr: p.nameAr ? `${p.nameAr} 2` : null })}><Copy className="h-3.5 w-3.5" aria-hidden />{L('Copy', 'انسخ')}</Button>}
                  {can('family_packages', 'delete') && p.status !== 'PUBLISHED' && !p.children && <Button size="sm" variant="ghost" className="h-10 text-rose-700" aria-label={L('Delete', 'امسح')} onClick={async () => { if (await ask(L(`Delete ${p.name}?`, `تمسح «${p.nameAr || p.name}»؟`))) await act(() => fetchApi(`/api/family-packages/${p.id}`, { method: 'DELETE' })) }}><Trash2 className="h-4 w-4" /></Button>}
                </div>}
              </article>
            ))}
          </div>
        </TabsContent>
        {data?.canCost && <TabsContent value="compare" className="pt-3"><PackageCompare rows={rows} settings={data.settings} /></TabsContent>}
        <TabsContent value="tasks" className="pt-3"><PackageTasks /></TabsContent>
        <TabsContent value="report" className="pt-3"><PackageReport /></TabsContent>
        {approve && data && <TabsContent value="settings" className="pt-3"><PackageSettings settings={data.settings} /></TabsContent>}
      </Tabs>
      {edit && <PackageEditor row={edit === 'NEW' ? null : edit} canCost={!!data?.canCost} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); void refresh() }} />}
    </PageFrame>
  )
}
