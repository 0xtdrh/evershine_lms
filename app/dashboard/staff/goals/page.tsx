'use client'

/** 1-هـ: what the team needs (S2733), session visits (S2686) and the goals of each job (S2684), in one place. */
import { Target } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Needed } from '@/components/staff/Needed'
import { Visits } from '@/components/staff/Visits'
import { Goals } from '@/components/staff/Goals'

export default function TeamQualityPage() {
  useI18n()
  const { can, ready } = useMyPermissions(), [tab, setTab] = useUrlTab()
  const tabs = [
    ...(can('teachers', 'update') ? [{ k: 'needed', t: L('We need an instructor', 'محتاجين مدرب'), el: <Needed /> }] : []),
    ...(can('education_stats', 'approve') ? [{ k: 'visits', t: L('Session visits', 'زيارات الجودة'), el: <Visits /> }] : []),
    ...(can('team_rankings', 'read') ? [{ k: 'goals', t: L('Goals', 'الأهداف'), el: <Goals /> }] : []),
  ]
  if (!ready) return null
  if (!tabs.length) return <AccessDenied />
  const on = tabs.some((x) => x.k === tab) ? tab! : tabs[0].k
  return (
    <PageFrame width="max-w-6xl">
      <PageHeader icon={Target} title={L('Team needs and goals', 'احتياج الفريق وأهدافه')} help={L('Groups with no instructor, visits to sessions, and what each job should reach.', 'الجروبات اللي مالهاش مدرب، وزيارات الحصص، وكل شغلانة المفروض توصل لإيه.')} />
      <Tabs value={on} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">{tabs.map((x) => <TabsTrigger key={x.k} value={x.k} className="min-h-11">{x.t}</TabsTrigger>)}</TabsList>
        {tabs.map((x) => <TabsContent key={x.k} value={x.k} className="mt-3">{x.el}</TabsContent>)}
      </Tabs>
    </PageFrame>
  )
}
