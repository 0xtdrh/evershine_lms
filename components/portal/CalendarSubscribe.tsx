'use client'
/**
 * Fix batch 22/12 (ease item, S641): «add the sessions to my phone's calendar». One private link for the whole family; the
 * phone refreshes it by itself, so holidays / cancelled sessions / new times show there too. webcal:// opens the calendar app
 * on iPhone and most Android phones; «copy the link» is for Google Calendar (Other calendars → From URL).
 */
import { useQuery } from '@tanstack/react-query'
import { CalendarPlus, Copy } from 'lucide-react'
import { fetchApi } from '@/lib/api-client'
import { notify } from '@/lib/notify'
import { L } from '@/lib/i18n/client'

export function CalendarSubscribe() {
  const { data } = useQuery({ queryKey: ['calendar-link'], queryFn: () => fetchApi<{ https: string; webcal: string }>('/api/guardian-portal/calendar-link'), retry: false, staleTime: 3_600_000 })
  if (!data) return null
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl border border-indigo-100 bg-indigo-50/60 p-3 text-sm" data-testid="calendar-subscribe">
      <CalendarPlus className="h-5 w-5 shrink-0 text-indigo-600" aria-hidden />
      <p className="min-w-0 flex-1 text-indigo-900">{L('Put the sessions in your phone calendar — it updates by itself.', 'حط الحصص في تقويم موبايلك — بتتحدّث لوحدها.')}</p>
      <a href={data.webcal} className="inline-flex min-h-10 items-center rounded-lg bg-indigo-600 px-3 font-semibold text-white hover:bg-indigo-700">{L('Add', 'ضيفها')}</a>
      <button type="button" className="inline-flex min-h-10 items-center gap-1 rounded-lg border border-indigo-200 bg-white px-3 font-semibold text-indigo-700"
        onClick={() => navigator.clipboard.writeText(data.https).then(() => notify.success(L('Link copied — paste it in Google Calendar (From URL)', 'اتنسخ اللينك — حطه في Google Calendar (من رابط)')))}>
        <Copy className="h-4 w-4" aria-hidden />{L('Copy link', 'انسخ اللينك')}</button>
    </div>
  )
}
