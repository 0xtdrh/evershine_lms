'use client'

/** Events on the groups calendar: a small strip of the event days in the shown range (opens the event). */
import Link from 'next/link'
import { useQuery } from '@tanstack/react-query'
import { fetchApi } from '@/lib/api-client'
import { useMyPermissions } from '@/hooks/use-my-permissions'
import { L } from '@/lib/i18n/client'
import { KIND_ICON, dayText } from './labels'

interface Row { id: string; kind: string; title: { en: string; ar: string }; date: string; start: string; end: string }

export function CalendarEvents({ from, to }: { from: string; to: string }) {
  const { can } = useMyPermissions()
  const { data } = useQuery({ queryKey: ['events-calendar', from, to], queryFn: () => fetchApi<Row[]>(`/api/events/calendar?from=${from}&to=${to}`), enabled: can('events', 'read') })
  if (!data?.length) return null
  return (
    <section className="flex flex-wrap gap-2 rounded-2xl border border-fuchsia-200 bg-fuchsia-50 p-2">
      <span className="text-xs font-semibold text-fuchsia-900">{L('Events', 'الفعاليات')}:</span>
      {data.map((e) => (
        <Link key={`${e.id}-${e.date}`} href={`/dashboard/events?id=${e.id}`} className="rounded-full border border-fuchsia-200 bg-white px-2 py-0.5 text-xs text-fuchsia-900 hover:border-fuchsia-400">
          {KIND_ICON[e.kind]} {dayText(e.date)} {e.start} · {L(e.title.en, e.title.ar)}
        </Link>
      ))}
    </section>
  )
}
