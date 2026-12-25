'use client'

/** Phase C: switch each notification type on or off for everyone; on top, the quiet hours at night (S1353).
 *  S2433 (owner 24/12): each team notification has «who receives it» (roles / titles / people + the owner's summary only). */

import { useMyPermissions } from '@/hooks/use-my-permissions'
import { useEffect, useState } from 'react'
import { useSession } from 'next-auth/react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { AccessDenied } from '@/components/AccessDenied'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { BellRing, Loader2 } from 'lucide-react'
import { RhythmCard } from '@/components/notifications/RhythmCard'
import type { Rhythm } from '@/lib/notifications/rhythm-rules'
import { QuietHoursCard } from '@/components/notifications/QuietHoursCard'
import { RecipientsEditor, type Choices, type Rule } from '@/components/notifications/RecipientsEditor'
import type { QuietSettings } from '@/lib/quiet/rules'
import { EVENT_AR } from '@/lib/notifications/events-ar'
import { L, useI18n } from '@/lib/i18n/client'

interface Event { key: string; label: string; description: string; audience: 'PARENT' | 'STAFF'; on: boolean }

export default function NotificationSettingsPage() {
  useI18n() // re-render on a language switch
  const { data: session } = useSession()
  const role = session?.user?.role
  const { can, ready: permsReady } = useMyPermissions() // effective permissions (Permissions page + overrides)
  const allowed = can('notification_settings', 'read')
  const canEdit = can('notification_settings', 'update')
  const qc = useQueryClient()
  const { data } = useQuery({ queryKey: ['notification-settings'], queryFn: () => fetchApi<{ whatsappAuto: boolean; quiet: QuietSettings; rhythm: Rhythm; events: Event[]; recipients: Record<string, Rule>; choices: Choices }>('/api/notifications/settings'), enabled: allowed })
  const [on, setOn] = useState<Record<string, boolean>>({})
  const [rules, setRules] = useState<Record<string, Rule>>({})
  useEffect(() => { if (data) { setOn(Object.fromEntries(data.events.map((e) => [e.key, e.on]))); setRules(data.recipients ?? {}) } }, [data])
  const save = useMutation({
    mutationFn: () => fetchApi('/api/notifications/settings', { method: 'PUT', body: JSON.stringify({ switches: on, recipients: rules }) }),
    onSuccess: () => { notify.success(L('Notification settings saved', 'إعدادات الإشعارات اتحفظت')); qc.invalidateQueries({ queryKey: ['notification-settings'] }) },
    onError: (e: Error) => notify.error(e.message),
  })
  if (!role) return null
  if (role && !permsReady) return null
  if (!allowed) return <AccessDenied title={L('Notifications', 'الإشعارات')} message={L("You don't have access to notification settings.", 'مش مسموح لك بإعدادات الإشعارات.')} />
  const section = (aud: Event['audience'], title: string, desc: string) => (
    <Card>
      <CardHeader className="pb-2"><CardTitle className="text-base">{title}</CardTitle><CardDescription>{desc}</CardDescription></CardHeader>
      <CardContent className="divide-y divide-slate-100">
        {(data?.events ?? []).filter((e) => e.audience === aud).map((e) => (
          <div key={e.key} className="py-2.5">
            <label className="flex cursor-pointer items-center justify-between gap-3">
              <span><span className="block text-sm font-medium text-slate-800">{L(e.label, EVENT_AR[e.key]?.[0] ?? e.label)}</span><span className="block text-xs text-slate-500">{L(e.description, EVENT_AR[e.key]?.[1] ?? e.description)}</span></span>
              <input type="checkbox" className="h-5 w-5 accent-indigo-600" checked={on[e.key] ?? true} disabled={!canEdit} onChange={(ev) => setOn({ ...on, [e.key]: ev.target.checked })} />
            </label>
            {aud === 'STAFF' && e.key !== 'OWNER_DIGEST' && <RecipientsEditor rule={rules[e.key]} choices={data?.choices} disabled={!canEdit} onChange={(r) => setRules((all) => { const next = { ...all }; if (r) next[e.key] = r; else delete next[e.key]; return next })} />}
          </div>
        ))}
      </CardContent>
    </Card>
  )
  return (
    <div className="space-y-6">
      <div>
        <h1 className="flex items-center gap-2 text-2xl font-bold text-slate-900"><BellRing className="h-7 w-7 text-indigo-600" /> {L('Notifications', 'الإشعارات')}</h1>
        <p className="mt-1 text-sm text-slate-500">
          {L('Turn each notification on or off for everyone. Parents cannot turn them off themselves.', 'شغّل أو اقفل كل إشعار للكل. أولياء الأمور مش بيقدروا يقفلوها بنفسهم.')}
          {data && (` ${data.whatsappAuto ? L('WhatsApp is connected: parent notifications also go to WhatsApp.', 'واتساب متوصل: إشعارات الأهل بتروح على واتساب كمان.') : L('WhatsApp is not connected yet: notifications appear in the bell and on the phone app.', 'واتساب لسه مش متوصل: الإشعارات بتظهر في الجرس وعلى تطبيق الموبايل.')}`)}
        </p>
      </div>
      {!data ? <Loader2 className="h-5 w-5 animate-spin text-slate-400" /> : (
        <>
          <QuietHoursCard saved={data.quiet} canEdit={canEdit} />
          <RhythmCard key={JSON.stringify(data.rhythm)} saved={data.rhythm} events={data.events} canEdit={canEdit} />
          {section('PARENT', L('To parents and students', 'للأهل والطلاب'), L('Shown in the portal bell (and WhatsApp once connected).', 'بتظهر في جرس البوابة (وعلى واتساب لما يتوصل).'))}
          {section('STAFF', L('To staff', 'للموظفين'), L('Shown in the staff bell.', 'بتظهر في جرس الموظفين.'))}
          {canEdit && <Button onClick={() => save.mutate()} disabled={save.isPending}>{save.isPending && <Loader2 className="me-2 h-4 w-4 animate-spin" />} {L('Save', 'حفظ')}</Button>}
        </>
      )}
    </div>
  )
}
