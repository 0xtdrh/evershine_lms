'use client'

/**
 * 5-D targeted announcements (2026-10-17). Everyone: their announcements ("I read it" for important ones).
 * Senders: send (who × where), sent list with reach; approvers: waiting for approval; admins: settings.
 * Tabs open from links with ?tab= (today's tasks, settings / reports centres).
 */

import { ICONS } from '@/lib/ui/icons'
import { PageFrame } from '@/components/ui/page-frame'
import { PageHeader } from '@/components/ui/page-header'
import { ScreenNumbers } from '@/components/ui/key-numbers'
import { AttentionLine } from '@/components/ui/attention-line'
import { useSession } from 'next-auth/react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { L, useI18n } from '@/lib/i18n/client'
import { useUrlTab } from '@/hooks/use-url-tab'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { AnnouncementFeed } from '@/components/announcements/AnnouncementFeed'
import { AnnouncementForm } from '@/components/announcements/AnnouncementForm'
import { AnnouncementList, AnnouncementSettingsCard } from '@/components/announcements/AnnouncementManage'
import { Megaphone, Plus } from 'lucide-react'

export default function AnnouncementsPage() {
  useI18n()
  const { data: session } = useSession()
  const { can, ready } = useMyPermissions()
  const [urlTab, setUrlTab] = useUrlTab()
  const role = session?.user?.role ?? ''
  const canSend = ready && can('announcements', 'create')
  const canApprove = ready && can('announcements', 'approve')
  const isAdmin = ['SUPER_ADMIN', 'ADMIN'].includes(role) && canApprove
  const tab = urlTab ?? 'inbox'
  const staff = canSend || canApprove
  return (
    <PageFrame width="max-w-6xl" phoneBar={canSend}>
      <PageHeader
        icon={ICONS.announcement}
        title={L('Announcements', 'الإعلانات')}
        help={canSend
          ? L('Send to parents, students, instructors or staff — the whole company, a branch, a partner, a track, a course, a level, a group or chosen students.', 'ابعت لأولياء الأمور أو الطلاب أو المدربين أو الموظفين — الشركة كلها، فرع، شريك، تراك، كورس، مستوى، جروب، أو طلاب بالاسم.')
          : L('News and important notices from TechNova.', 'أخبار وتنبيهات مهمة من TechNova.')}
        primary={{ label: L('New announcement', 'إعلان جديد'), icon: Plus, hidden: !canSend, onClick: () => setUrlTab('new') }}
        more={isAdmin ? [{ label: L('Settings', 'الإعدادات'), onClick: () => setUrlTab('settings') }] : []}
      />
      {staff && <ScreenNumbers screen="announcements" pick={(n) => n.key === 'AN_PENDING' && canApprove ? { active: tab === 'pending', onClick: () => setUrlTab('pending') } : (n.key === 'AN_MONTH' || n.key === 'AN_ACK_WAIT') ? { active: tab === 'sent', onClick: () => setUrlTab('sent') } : undefined} />}
      {staff && <AttentionLine screen="announcements" />}
      <Tabs value={tab} onValueChange={setUrlTab}>
        <TabsList className="flex-wrap">
          <TabsTrigger value="inbox">{L('My announcements', 'إعلاناتي')}</TabsTrigger>
          {canSend && <TabsTrigger value="new">{L('Send', 'إرسال')}</TabsTrigger>}
          {(canSend || canApprove) && <TabsTrigger value="sent">{L('Sent', 'المبعوتة')}</TabsTrigger>}
          {canApprove && <TabsTrigger value="pending">{L('Waiting approval', 'مستنية موافقة')}</TabsTrigger>}
          {isAdmin && <TabsTrigger value="settings">{L('Settings', 'الإعدادات')}</TabsTrigger>}
        </TabsList>
        <TabsContent value="inbox" className="mt-4"><AnnouncementFeed /></TabsContent>
        {canSend && <TabsContent value="new" className="mt-4"><AnnouncementForm onSent={() => setUrlTab('sent')} /></TabsContent>}
        {(canSend || canApprove) && <TabsContent value="sent" className="mt-4"><AnnouncementList tab="sent" canApprove={canApprove} /></TabsContent>}
        {canApprove && <TabsContent value="pending" className="mt-4"><AnnouncementList tab="pending" canApprove={canApprove} /></TabsContent>}
        {isAdmin && <TabsContent value="settings" className="mt-4"><AnnouncementSettingsCard /></TabsContent>}
      </Tabs>
    </PageFrame>
  )
}
