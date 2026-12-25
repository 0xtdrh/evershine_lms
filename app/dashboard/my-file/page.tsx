'use client'

/** S2681: «My file» — the employee sees his own page, read only: pay, times and leaves, work, papers dates, permissions. */
import { UserRound } from 'lucide-react'
import { useSession } from 'next-auth/react'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PayPart, TimePart, WorkPart } from '@/components/staff/PartPanels'
import { isStaffRole } from '@/lib/staff/rules'

export default function MyFilePage() {
  useI18n()
  const { data: s, status } = useSession()
  const [tab, setTab] = useUrlTab()
  if (status === 'loading') return null
  if (!isStaffRole(s?.user?.role ?? '')) return <AccessDenied />
  return (
    <PageFrame width="max-w-5xl">
      <PageHeader icon={UserRound} title={L('My file', 'ملفي')} help={L('Your deal, payslips, leave balance, stand-in and work. To change something, ask your manager.', 'اتفاقك وقسايمك ورصيد إجازاتك ونايبك وشغلك. لو عايز تغيّر حاجة كلّم مديرك.')} />
      <Tabs value={tab ?? 'time'} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start"><TabsTrigger value="time">{L('Times and leaves', 'مواعيدي وإجازاتي')}</TabsTrigger><TabsTrigger value="work">{L('My work', 'شغلي')}</TabsTrigger><TabsTrigger value="pay">{L('My pay', 'أجري')}</TabsTrigger></TabsList>
        <TabsContent value="time" className="pt-3"><TimePart id="me" /></TabsContent>
        <TabsContent value="work" className="pt-3"><WorkPart id="me" /></TabsContent>
        <TabsContent value="pay" className="pt-3"><PayPart id="me" /></TabsContent>
      </Tabs>
    </PageFrame>
  )
}
