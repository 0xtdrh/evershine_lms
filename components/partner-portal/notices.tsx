'use client'

/**
 * ZG09 test (18/12): the partner's own notifications (statement ready / approved, payment received / late).
 * Opened from the bell in the portal header; opening the list marks them read.
 */
import { useEffect } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell } from 'lucide-react'
import { L, useI18n } from '@/lib/i18n/client'
import { get, send, Empty, Loading, Failed } from './bits'

export interface Notice { id: string; title: string; message: string; titleAr: string | null; messageAr: string | null; isRead: boolean; createdAt: string }
export const noticesKey = (as: string | null) => ['pp-notices', as]
export const useNotices = (as: string | null) => useQuery({ queryKey: noticesKey(as), queryFn: () => get<{ items: Notice[]; unread: number }>('/api/partner-portal/notifications', as), refetchInterval: 120_000, retry: false })

export function BellButton({ as, open, onClick }: { as: string | null; open: boolean; onClick: () => void }) {
  const n = useNotices(as).data?.unread ?? 0
  return (
    <button type="button" aria-label={L('Notifications', 'التنبيهات')} aria-pressed={open} onClick={onClick} className={`relative rounded-lg p-2 hover:bg-slate-100 ${open ? 'text-blue-700' : 'text-slate-600'}`}>
      <Bell className="h-4 w-4" />
      {n > 0 && <span className="absolute -top-0.5 -end-0.5 min-w-4 rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-4 text-white">{n > 9 ? '9+' : n}</span>}
    </button>
  )
}

export function NoticesScreen({ as }: { as: string | null }) {
  const { locale } = useI18n()
  const ar = locale === 'ar'
  const qc = useQueryClient()
  const q = useNotices(as)
  const unread = q.data?.unread ?? 0
  useEffect(() => {
    if (unread > 0) send('/api/partner-portal/notifications', as, 'POST', {}).then(() => qc.invalidateQueries({ queryKey: noticesKey(as) })).catch(() => undefined)
  }, [unread]) // eslint-disable-line react-hooks/exhaustive-deps
  if (q.isLoading) return <Loading />
  if (q.error) return <Failed error={q.error} />
  const items = q.data?.items ?? []
  return (
    <section className="space-y-2">
      <h2 className="flex items-center gap-2 text-base font-bold text-slate-900"><Bell className="h-4 w-4 text-blue-600" />{L('Notifications', 'التنبيهات')}</h2>
      {!items.length ? <Empty>{L('Nothing new.', 'مفيش جديد.')}</Empty> : items.map((n) => (
        <div key={n.id} className={`rounded-xl border bg-white p-3 ${n.isRead ? 'border-slate-200' : 'border-blue-300 ring-1 ring-blue-100'}`}>
          <p className="text-sm font-semibold text-slate-900">{ar && n.titleAr ? n.titleAr : n.title}</p>
          <p className="mt-0.5 text-sm text-slate-600">{ar && n.messageAr ? n.messageAr : n.message}</p>
          <p className="mt-1 text-[11px] text-slate-400">{new Date(n.createdAt).toLocaleString(ar ? 'ar-EG-u-nu-latn' : 'en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Africa/Cairo' })}</p>
        </div>
      ))}
    </section>
  )
}
