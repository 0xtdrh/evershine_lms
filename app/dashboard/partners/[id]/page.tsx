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
  return (
    <div className="space-y-4">
      <Link href="/dashboard/partners" className="inline-flex items-center gap-1 text-xs text-slate-500 hover:text-slate-800"><ArrowLeft className="h-3.5 w-3.5 rtl:rotate-180" />{L('All partners', 'كل الشركاء')}</Link>
      <div>
        <h1 className="flex items-center gap-2 text-xl font-bold text-slate-900"><Handshake className="h-5 w-5 text-indigo-600" />{p.name}</h1>
        <p className="text-sm text-slate-500">{kindLabel(p.kind)}{!p.isActive ? ` · ${L('Stopped', 'موقوف')}` : ''}</p>
        <a href={`/reports/partner/${p.id}`} target="_blank" rel="noopener" className="mt-1 inline-flex items-center gap-1 text-xs text-indigo-700 hover:underline"><FileText className="h-3.5 w-3.5" />{L('Partner report (PDF)', 'تقرير الشريك (PDF)')}</a>
      </div>
      {/* retest 18/12: an unknown or hidden ?tab= (e.g. «statements» without the right) opened an empty page */}
      <Tabs value={urlTab && TABS.includes(urlTab) && (urlTab !== 'statements' || fin('read')) && (urlTab !== 'permissions' || isSuper) ? urlTab : 'portal'} onValueChange={setUrlTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="portal">{L('Cooperation & portal', 'التعاون والبوابة')}</TabsTrigger>
          <TabsTrigger value="ops">{L('Day-to-day', 'التشغيل اليومي')}</TabsTrigger>
          <TabsTrigger value="card">{L('Card & health', 'البطاقة والصحة')}</TabsTrigger>
          <TabsTrigger value="growth">{L('Registration & reports', 'التسجيل والتقارير')}</TabsTrigger>
          <TabsTrigger value="events">{L('Events & logo', 'الفعاليات واللوجو')}</TabsTrigger>
          <TabsTrigger value="places">{L('Places', 'الأماكن')} ({p.places.length})</TabsTrigger>
          <TabsTrigger value="programs">{L('Levels offered', 'المستويات المتاحة')}</TabsTrigger>
          <TabsTrigger value="rooms">{L('Rooms', 'القاعات')}</TabsTrigger>
          <TabsTrigger value="people">{L('Groups · students · instructors', 'الجروبات · الطلاب · المدربين')}</TabsTrigger>
          <TabsTrigger value="join">{L('Join code & link', 'كود ولينك الانضمام')}</TabsTrigger>
          <TabsTrigger value="relations">{L('Contacts & meetings', 'المسؤولين والاجتماعات')}</TabsTrigger>
          <TabsTrigger value="packages">{L('Packages', 'الباقات')}</TabsTrigger>
          <TabsTrigger value="deals">{L('Deal', 'الاتفاق')}</TabsTrigger>
          {fin('read') && <TabsTrigger value="statements">{L('Statements', 'كشوف الحساب')}</TabsTrigger>}
          <TabsTrigger value="contracts">{L('Contracts', 'العقود')} ({p.contracts.length})</TabsTrigger>
          <TabsTrigger value="info">{L('Details', 'البيانات')}</TabsTrigger>
          <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>
          {isSuper && <TabsTrigger value="permissions">{L('Permissions', 'الصلاحيات')}</TabsTrigger>}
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
