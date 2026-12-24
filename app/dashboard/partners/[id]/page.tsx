'use client'

/** M1: one partner — details, places, contracts (+ files and renewal alert), and permissions for its places. */

import { use } from 'react'
import Link from 'next/link'
import { useSession } from 'next-auth/react'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { L } from '@/lib/i18n/client'
import { Card, CardContent } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { AccessDenied } from '@/components/AccessDenied'
import { kindLabel } from '@/components/partners/bits'
import { PartnerInfoForm } from '@/components/partners/PartnerInfoForm'
import { PartnerPlaces } from '@/components/partners/PartnerPlaces'
import { PartnerContracts } from '@/components/partners/PartnerContracts'
import { PartnerDeals } from '@/components/partners/PartnerDeals'
import { PartnerStatements } from '@/components/partners/PartnerStatements'
import { PlacePermissions } from '@/components/partners/PlacePermissions'
import type { PartnerDetail } from '@/components/partners/types'
import { ArrowLeft, FileText, Handshake, Loader2 } from 'lucide-react'
import { PlacePeople } from '@/components/places/PlacePeople'
import { PartnerJoinCard } from '@/components/partners/PartnerJoinCard'
import { PlacePrograms } from '@/components/places/PlacePrograms'
import { PlaceRooms } from '@/components/places/PlaceRooms'
import { PartnerRelations } from '@/components/partners/PartnerRelations'
import { PartnerPortalTab } from '@/components/partners/PartnerPortalTab'
import { PartnerSettingsCard } from '@/components/partners/PartnerSettingsCard'
import { PartnerPackages } from '@/components/partners/PartnerPackages'
import { PartnerOpsPanel } from '@/components/partners/PartnerOpsPanel'
import { PartnerAddonOrders } from '@/components/partners/PartnerAddons'
import { PartnerGrowthPanel } from '@/components/partners/PartnerGrowthPanel'
import { PartnerEventsTab } from '@/components/partners/PartnerEventsTab'
import { PartnerCardPanel } from '@/components/partners/PartnerCardPanel'
import { useUrlTab } from '@/hooks/use-url-tab'

const TABS = ['settings', 'portal', 'ops', 'card', 'growth', 'events', 'places', 'programs', 'rooms', 'people', 'join', 'relations', 'packages', 'deals', 'statements', 'contracts', 'info', 'permissions']

// S1116 / S2072: the partner page in 4 groups (cooperation · day-to-day · money · data)
const TAB_GROUPS = [
  { key: 'coop', en: 'Cooperation', ar: 'التعاون', first: 'portal' },
  { key: 'ops', en: 'Day-to-day', ar: 'التشغيل', first: 'ops' },
  { key: 'money', en: 'Money', ar: 'الفلوس', first: 'deals' },
  { key: 'data', en: 'Data', ar: 'البيانات', first: 'info' },
] as const
const TAB_GROUP_OF: Record<string, string> = { portal: 'coop', card: 'coop', growth: 'coop', events: 'coop', join: 'coop', relations: 'coop', ops: 'ops', places: 'ops', programs: 'ops', rooms: 'ops', people: 'ops', deals: 'money', packages: 'money', statements: 'money', contracts: 'money', info: 'data', settings: 'data', permissions: 'data' }

export default function PartnerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params)
  const { data: session } = useSession()
  const isSuper = session?.user?.role === 'SUPER_ADMIN'
  const { data: perms } = useQuery({
    queryKey: ['my-permissions', session?.user?.role],
    queryFn: () => fetchApi<{ permissions: Record<string, string[]> }>('/api/me/permissions'),
    staleTime: 60_000,
    enabled: !!session?.user?.role,
  })
  // ZG05 test (18/12): /dashboard/partners/<id>?tab=statements (search, reports, notifications) opens that tab
  const [urlTab, setUrlTab] = useUrlTab()
  const can = (a: string) => !!perms?.permissions?.partners?.includes(a)
  const fin = (a: string) => !!perms?.permissions?.partner_finance?.includes(a)
  const { data: p, isLoading, error } = useQuery({ queryKey: ['partner', id], queryFn: () => fetchApi<PartnerDetail>(`/api/partners/${id}`), enabled: can('read') })
  if (perms && !can('read')) return <AccessDenied />
  if (isLoading || !perms) return <div className="flex justify-center py-10"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
  if (error || !p) return <p className="text-sm text-rose-600">{(error as Error)?.message ?? L('Not found', 'مش موجود')}</p>
  const curTab = urlTab && TABS.includes(urlTab) && (urlTab !== 'statements' || fin('read')) && (urlTab !== 'permissions' || isSuper) ? urlTab : 'portal'
  const tabGroup = TAB_GROUP_OF[curTab] ?? 'coop'
  return (
    <div className="space-y-4">
      <Link href="/dashboard/partners" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />{L('All partners', 'كل الشركاء')}</Link>
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Handshake className="h-5 w-5 text-indigo-600" />{p.name}</h1>
        <p className="text-sm text-slate-500">{kindLabel(p.kind)}{!p.isActive ? ` · ${L('Stopped', 'موقوف')}` : ''}</p>
        <a href={`/reports/partner/${p.id}`} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-700 hover:underline"><FileText className="h-3.5 w-3.5" />{L('Partner report (PDF)', 'تقرير الشريك (PDF)')}</a>
      </div>
      {/* retest 18/12: an unknown or hidden ?tab= (e.g. «statements» without the right) opened an empty page */}
      <Tabs value={curTab} onValueChange={setUrlTab}>
        {/* S1116 / S2072 (owner 24/12): the 18 tabs in 4 groups — pick the group, then its tab */}
        <div className="mb-2 grid grid-cols-4 gap-1 rounded-xl bg-slate-100 p-1" role="tablist" aria-label={L('Partner sections', 'أقسام الشريك')}>
          {TAB_GROUPS.map((g) => <button key={g.key} type="button" role="tab" aria-selected={tabGroup === g.key} data-testid={`pg-${g.key}`} onClick={() => setUrlTab(g.first)} className={`rounded-lg px-2 py-1.5 text-xs font-semibold sm:text-sm ${tabGroup === g.key ? 'bg-white text-indigo-700 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}>{L(g.en, g.ar)}</button>)}
        </div>
        <TabsList className="flex-wrap">
          {tabGroup === 'coop' && <TabsTrigger value="portal">{L('Cooperation & portal', 'التعاون والبوابة')}</TabsTrigger>}
          {tabGroup === 'ops' && <TabsTrigger value="ops">{L('Day-to-day', 'التشغيل اليومي')}</TabsTrigger>}
          {tabGroup === 'coop' && <TabsTrigger value="card">{L('Card & health', 'البطاقة والصحة')}</TabsTrigger>}
          {tabGroup === 'coop' && <TabsTrigger value="growth">{L('Registration & reports', 'التسجيل والتقارير')}</TabsTrigger>}
          {tabGroup === 'coop' && <TabsTrigger value="events">{L('Events & logo', 'الفعاليات واللوجو')}</TabsTrigger>}
          {tabGroup === 'ops' && <TabsTrigger value="places">{L('Places', 'الأماكن')} ({p.places.length})</TabsTrigger>}
          {tabGroup === 'ops' && <TabsTrigger value="programs">{L('Levels offered', 'المستويات المتاحة')}</TabsTrigger>}
          {tabGroup === 'ops' && <TabsTrigger value="rooms">{L('Rooms', 'القاعات')}</TabsTrigger>}
          {tabGroup === 'ops' && <TabsTrigger value="people">{L('Groups · students · instructors', 'الجروبات · الطلاب · المدربين')}</TabsTrigger>}
          {tabGroup === 'coop' && <TabsTrigger value="join">{L('Join code & link', 'كود ولينك الانضمام')}</TabsTrigger>}
          {tabGroup === 'coop' && <TabsTrigger value="relations">{L('Contacts & meetings', 'المسؤولين والاجتماعات')}</TabsTrigger>}
          {tabGroup === 'money' && <TabsTrigger value="deals">{L('Deal', 'الاتفاق')}</TabsTrigger>}
          {tabGroup === 'money' && <TabsTrigger value="packages">{L('Packages', 'الباقات')}</TabsTrigger>}
          {fin('read') && tabGroup === 'money' && <TabsTrigger value="statements">{L('Statements', 'كشوف الحساب')}</TabsTrigger>}
          {tabGroup === 'money' && <TabsTrigger value="contracts">{L('Contracts', 'العقود')} ({p.contracts.length})</TabsTrigger>}
          {tabGroup === 'data' && <TabsTrigger value="info">{L('Details', 'البيانات')}</TabsTrigger>}
          {tabGroup === 'data' && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
          {isSuper && tabGroup === 'data' && <TabsTrigger value="permissions">{L('Permissions', 'الصلاحيات')}</TabsTrigger>}
        </TabsList>
        <Card className="mt-3"><CardContent className="p-4">
          <TabsContent value="portal"><PartnerPortalTab partnerId={p.id} canEdit={can('update')} /></TabsContent>
          <TabsContent value="ops" className="space-y-3"><PartnerAddonOrders partnerId={p.id} canEdit={can('update')} /><PartnerOpsPanel partnerId={p.id} canEdit={can('update')} canManage={can('delete')} canPay={!!perms?.permissions?.fees?.includes('update')} /></TabsContent>
          <TabsContent value="card"><PartnerCardPanel partnerId={p.id} canEdit={can('update')} canManage={can('delete')} /></TabsContent>
          <TabsContent value="growth"><PartnerGrowthPanel partnerId={p.id} canEdit={can('update')} canManage={can('delete')} /></TabsContent>
          <TabsContent value="events"><PartnerEventsTab partnerId={p.id} canEdit={can('update')} /></TabsContent>
          <TabsContent value="places"><PartnerPlaces p={p} canEdit={can('update')} /></TabsContent>
          <TabsContent value="programs">{p.places.length ? <div className="space-y-5">{p.places.map((x) => <div key={x.id}><p className="mb-1 text-sm font-semibold">{x.name}</p><PlacePrograms campusId={x.id} /></div>)}</div> : <p className="text-sm text-slate-500">{L('Add a place first.', 'ضيف مكان الأول.')}</p>}</TabsContent>
          <TabsContent value="rooms">{p.places.length ? <div className="space-y-5">{p.places.map((x) => <div key={x.id}><p className="mb-1 text-sm font-semibold">{x.name}</p><PlaceRooms campusId={x.id} canEdit={can('update')} /></div>)}</div> : <p className="text-sm text-slate-500">{L('Add a place first.', 'ضيف مكان الأول.')}</p>}</TabsContent>
          <TabsContent value="people">{p.places.length ? <PlacePeople places={p.places.map((x) => ({ id: x.id, name: x.name }))} /> : <p className="text-sm text-slate-500">{L('Add a place first.', 'ضيف مكان الأول.')}</p>}</TabsContent>
          <TabsContent value="join"><PartnerJoinCard partnerId={p.id} canEdit={can('update')} /></TabsContent>
          <TabsContent value="relations"><PartnerRelations partnerId={p.id} canEdit={can('update')} /></TabsContent>
          <TabsContent value="packages"><PartnerPackages partnerId={p.id} canEdit={can('update')} canMoney={fin('read')} canApprove={fin('approve')} /></TabsContent>
          <TabsContent value="deals"><PartnerDeals p={p} canEdit={can('update')} /></TabsContent>
          {fin('read') && <TabsContent value="statements"><PartnerStatements p={p} perms={{ create: fin('create'), approve: fin('approve'), update: fin('update') }} owner={isSuper} /></TabsContent>}
          <TabsContent value="contracts"><PartnerContracts p={p} canEdit={can('update')} canDelete={can('delete')} /></TabsContent>
          <TabsContent value="info"><PartnerInfoForm p={p} canEdit={can('update')} canDelete={can('delete')} /></TabsContent>
          <TabsContent value="settings"><PartnerSettingsCard partnerId={p.id} canEdit={can('update')} /></TabsContent>
          {isSuper && <TabsContent value="permissions"><PlacePermissions p={p} /></TabsContent>}
        </CardContent></Card>
      </Tabs>
    </div>
  )
}
