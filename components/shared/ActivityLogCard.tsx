'use client'

import { accountName } from '@/lib/staff/account-name'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card'
import { History, Sparkles } from 'lucide-react'
import { Skeleton } from '@/components/ui/skeleton'
import { L, useI18n } from '@/lib/i18n/client'
import { AUDIT_ACTION, AUDIT_TYPE_AR } from '@/lib/audit/labels'
import { roleName } from '@/lib/i18n/roles'

interface ActivityEntry {
  id: string
  action: string
  entityType: string
  changes: unknown
  timestamp: string
  user?: { email: string; role: string; displayName?: string | null }
}

interface ActivityLogCardProps {
  apiUrl: string
  title: string
  description: string
  emptyText?: string
}

function formatChange(changes: unknown): string {
  if (!changes || typeof changes !== 'object') return ''
  const changeRecords = Object.entries(changes as Record<string, unknown>)
    .slice(0, 3)
    .map(([key, value]) => `${key}: ${value && typeof value === 'object' ? Object.keys(value).slice(0, 4).join(', ') || '—' : String(value ?? '—')}`)
  return changeRecords.join(' · ')
}

export function ActivityLogCard({ apiUrl, title, description, emptyText = 'No activity recorded yet.' }: ActivityLogCardProps) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const { data: raw, isLoading } = useQuery({
    queryKey: ['activity-log', apiUrl],
    queryFn: () => fetchApi<ActivityEntry[]>(apiUrl),
  })

  const entries = Array.isArray(raw) ? raw : (raw as { data?: ActivityEntry[] })?.data ?? []

  return (
    <Card className="border border-slate-200/90 shadow-sm">
      <CardHeader className="pb-3">
        <CardTitle className="text-base flex items-center gap-2">
          <History className="w-4 h-4 text-slate-600" />
          {title}
        </CardTitle>
        <CardDescription className="text-xs text-slate-500">
          {description}
        </CardDescription>
      </CardHeader>
      <CardContent className="p-0">
        {isLoading ? (
          <div className="space-y-2 p-4">
            {Array.from({ length: 4 }).map((_, index) => (
              <Skeleton key={index} className="h-10 w-full rounded-lg" />
            ))}
          </div>
        ) : entries.length === 0 ? (
          <div className="p-6 text-center text-xs text-slate-500 flex flex-col items-center gap-3">
            <Sparkles className="w-8 h-8 text-slate-300" />
            <p>{emptyText}</p>
          </div>
        ) : (
          <ul className="space-y-2 max-h-72 overflow-y-auto p-4">
            {entries.map((entry) => (
              <li key={entry.id} className="group rounded-2xl border border-slate-200 bg-slate-50 p-4 hover:border-slate-300 transition-colors">
                <div className="flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
                    <span className="font-semibold text-slate-700">{AUDIT_ACTION[entry.action] ? L(AUDIT_ACTION[entry.action][0], AUDIT_ACTION[entry.action][1]) : entry.action}</span>
                    <span>• {ar ? AUDIT_TYPE_AR[entry.entityType] ?? entry.entityType : entry.entityType}</span>
                    <span>• {new Date(entry.timestamp).toLocaleString(L('en-GB', 'ar-EG-u-nu-latn'), { timeZone: 'Africa/Cairo', dateStyle: 'medium', timeStyle: 'short' })}</span>
                  </div>
                  <p className="text-sm text-slate-700 line-clamp-2">{formatChange(entry.changes) || L('Recorded action without details.', 'اتسجل من غير تفاصيل.')}</p>
                  {entry.user && (
                    <p className="text-[11px] text-slate-500">
                      {accountName(entry.user)} · {roleName(entry.user.role, ar ? 'ar' : 'en')}
                    </p>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}
