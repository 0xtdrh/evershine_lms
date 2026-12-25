'use client'

/** S2680 / S2725 / S2729: the payroll of a month (ready by itself), the pay deals, advances, new students, and the calculator. */
import { Banknote } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useUrlTab } from '@/hooks/use-url-tab'
import { AccessDenied } from '@/components/AccessDenied'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { PayrollSheet } from '@/components/payroll/PayrollSheet'
import { PayDeals } from '@/components/payroll/PayDeals'
import { Advances } from '@/components/payroll/Advances'
import { NewStudents } from '@/components/payroll/NewStudents'
import { HireCalculator } from '@/components/payroll/HireCalculator'
import { PayrollSettingsCard } from '@/components/payroll/PayrollSettingsCard'

export default function PayrollPage() {
  useI18n()
  const { can, ready } = useMyPermissions()
  const [tab, setTab] = useUrlTab()
  if (ready && !can('salaries', 'read')) return <AccessDenied />
  const approve = can('salaries', 'approve')
  return (
    <PageFrame>
      <PageHeader icon={Banknote} title={L('Payroll', 'المرتبات')} help={L('Write each person’s deal once. Every month the sheet counts itself; check what changed, then pay.', 'اكتب اتفاق كل موظف مرة واحدة. كل شهر الكشف بيتحسب لوحده: شوف المختلف، واصرف.')} />
      <Tabs value={tab ?? 'sheet'} onValueChange={setTab}>
        <TabsList className="flex h-auto w-full flex-wrap justify-start">
          <TabsTrigger value="sheet">{L('This month', 'كشف الشهر')}</TabsTrigger>
          <TabsTrigger value="deals">{L('Deals', 'الاتفاقات')}</TabsTrigger>
          <TabsTrigger value="advances">{L('Advances', 'السلف')}</TabsTrigger>
          <TabsTrigger value="students">{L('New students', 'الطلاب الجداد')}</TabsTrigger>
          {approve && <TabsTrigger value="calc">{L('Before you hire', 'قبل ما توظّف')}</TabsTrigger>}
          {approve && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="sheet" className="pt-3"><PayrollSheet /></TabsContent>
        <TabsContent value="deals" className="pt-3"><PayDeals /></TabsContent>
        <TabsContent value="advances" className="pt-3"><Advances /></TabsContent>
        <TabsContent value="students" className="pt-3"><NewStudents /></TabsContent>
        {approve && <TabsContent value="calc" className="pt-3"><HireCalculator /></TabsContent>}
        {approve && <TabsContent value="settings" className="pt-3"><PayrollSettingsCard /></TabsContent>}
      </Tabs>
    </PageFrame>
  )
}
