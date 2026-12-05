'use client'

/**
 * S332 (speed, owner 5/12): ONE request (GET /api/me/pulse) every 2 minutes feeds the badges, the bell and
 * "Your work today" — before, the layout, the bell and the bottom bar asked every 30 s (counts twice + the list).
 * - `usePulseSync()` (once, in the dashboard layout) polls; TanStack pauses it while the tab is hidden and asks
 *   again when the person comes back to the tab.
 * - The screens keep their old cache keys ('notification-counts', 'notifications', 'today-tasks'), so every
 *   `invalidateQueries` already written still works: a refresh of one of them asks the pulse again (requests made at
 *   the same moment share one call).
 */
import { useEffect } from 'react'
import { useQuery, useQueryClient, type QueryClient } from '@tanstack/react-query'
import { fetchApi, type PaginatedResult } from '@/lib/api-client'
import type { NotificationCounts } from '@/lib/notifications/module-map'

export const PULSE_EVERY_MS = 2 * 60_000

export interface Pulse<N = unknown, T = unknown> {
  counts: NotificationCounts
  notifications: PaginatedResult<N>
  today: { tasks: T[] }
}

const PULSE_KEY = ['pulse'] as const
const fetchPulse = () => fetchApi<Pulse>('/api/me/pulse')
/** a fresh pulse (one shared call when several ask at once) */
const freshPulse = (qc: QueryClient) => qc.fetchQuery({ queryKey: PULSE_KEY, queryFn: fetchPulse, staleTime: 0 })
const SLOT_STALE = PULSE_EVERY_MS - 10_000

export function usePulseSync(enabled = true) {
  const qc = useQueryClient()
  const { data } = useQuery({
    queryKey: PULSE_KEY,
    queryFn: fetchPulse,
    enabled,
    staleTime: SLOT_STALE,
    refetchInterval: PULSE_EVERY_MS,
    refetchOnWindowFocus: true,
  })
  useEffect(() => {
    if (!data) return
    qc.setQueryData(['notification-counts'], data.counts)
    qc.setQueryData(['notifications'], data.notifications)
    qc.setQueryData(['today-tasks'], data.today)
  }, [data, qc])
}

export function useBadgeCounts(enabled = true) {
  const qc = useQueryClient()
  return useQuery({ queryKey: ['notification-counts'], queryFn: async () => (await freshPulse(qc)).counts, staleTime: SLOT_STALE, enabled })
}

export function useBellNotifications<N>() {
  const qc = useQueryClient()
  return useQuery({ queryKey: ['notifications'], queryFn: async () => (await freshPulse(qc)).notifications as PaginatedResult<N>, staleTime: SLOT_STALE })
}

export function useTodayTasks<T>() {
  const qc = useQueryClient()
  return useQuery({ queryKey: ['today-tasks'], queryFn: async () => (await freshPulse(qc)).today as { tasks: T[] }, staleTime: SLOT_STALE })
}
